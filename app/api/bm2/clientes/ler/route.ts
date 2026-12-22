import { NextResponse } from 'next/server'
import { lerReceitaDoArquivo, classificarItens, ErroIa, type UsoIa } from '@/lib/bm2/ia'
import { quemEhDonoBm2, usosHoje, registrarUsoIa, LIMITE_DIARIO } from '@/lib/bm2/servidor'
import { lerArquivoDoSistema } from '@/lib/bm2/arquivoSistema'
import { normalizar } from '@/lib/bm2/arquivoPartes'
import {
  amostraDoArquivo, aplicarReceita, receitaPeloCabecalho,
  COBERTURA_MINIMA, LINHAS_MINIMAS, type ReceitaArquivo, type TipoItem,
} from '@/lib/bm2/arquivoReceita'
import { tipoPeloNome } from '@/lib/bm2/raioX'
import { createAdminClient } from '@/lib/supabase/admin'
import { guardarVisitas, visitasDasLinhas } from '@/lib/bm2/clientesServidor'
import { foraDoQuadro } from '@/lib/bm2/turbo'

/**
 * BarberMeta 2.0 · Clientes: lê um relatório do sistema SÓ para o histórico
 * de clientes (quem veio, quando, com quem, se é do clube). Não lança o mês
 * e não mexe nas vendas do Turbo: só grava as visitas em bm2_visitas.
 *
 * A tela manda um arquivo por vez (ex.: 3 meses = 3 pedidos), para cada um
 * caber no limite de 4,5 MB da Vercel. Repetir o mesmo relatório não
 * duplica (a visita é única por dia, hora, cliente e barbeiro).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Arquivo cru: uns 4,3 MB (o corpo do pedido na Vercel vai até 4,5 MB). Em base64, uns 3,2 MB. */
const MAX_BYTES = 4_400_000

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })

  // O arquivo vem cru (application/octet-stream) ou, do jeito antigo, em base64 num JSON.
  let buf: Buffer
  let sistema = ''
  const grande = 'O arquivo passa de 4 MB. Exporte em Excel ou CSV (fica bem menor), ou um mês por arquivo.'
  if ((request.headers.get('content-type') ?? '').startsWith('application/octet-stream')) {
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return NextResponse.json({ error: grande }, { status: 413 })
    buf = Buffer.from(await request.arrayBuffer())
  } else {
    let corpo: { arquivo?: { base64?: string }; sistema?: string }
    try {
      corpo = await request.json()
    } catch {
      return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
    }
    sistema = String(corpo.sistema ?? '').slice(0, 40)
    buf = Buffer.from(String(corpo.arquivo?.base64 ?? '').replace(/^data:[^,]+,/, ''), 'base64')
  }
  if (buf.length === 0) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
  if (buf.length > MAX_BYTES) return NextResponse.json({ error: grande }, { status: 413 })

  const { barbearia: b, db, userId } = quem
  if ((await usosHoje(b.id, 'clientes')) >= LIMITE_DIARIO.clientes) {
    return NextResponse.json({ error: `Chegou no limite de ${LIMITE_DIARIO.clientes} relatórios de clientes por dia. Amanhã libera de novo.` }, { status: 429 })
  }

  const lido = await lerArquivoDoSistema(buf)
  if (lido.tipo === 'erro') return NextResponse.json({ error: lido.mensagem }, { status: 400 })
  if (lido.tipo === 'pdf') {
    return NextResponse.json({ error: 'Este PDF é uma imagem (escaneado). Exporte do sistema em PDF de texto, Excel ou CSV.' }, { status: 422 })
  }
  const linhas = lido.tipo === 'longo' ? lido.linhas : lido.texto.split('\n')

  // Toda a equipe, inclusive quem já saiu: o relatório de meses atrás pode ter
  // o nome de quem não está mais na casa.
  const { data: equipeRaw } = await db.from('barbeiros').select('id, nome, ativo').eq('barbearia_id', b.id).order('nome')
  const equipe = ((equipeRaw ?? []) as { id: string; nome: string; ativo: boolean }[])
    .sort((x, y) => Number(y.ativo) - Number(x.ativo))
    .map(({ id, nome }) => ({ id, nome }))

  const gasto = { modelo: '', entrada: 0, saida: 0 }
  const somar = (u: UsoIa) => { gasto.modelo = u.modelo; gasto.entrada += u.entrada; gasto.saida += u.saida }
  const registrar = (ok: boolean) =>
    registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_clientes', uso: gasto.modelo ? { ...gasto } : null, ok })

  const serve = (r: ReceitaArquivo | null) => {
    if (!r) return null
    const res = aplicarReceita(linhas, r, { completarFim: !lido.pdf, equipe })
    return res.linhas.filter((l) => l.valor !== 0 || (l.comissao ?? 0) > 0).length >= LINHAS_MINIMAS && res.cobertura >= COBERTURA_MINIMA
      ? res
      : null
  }
  let res = serve(receitaPeloCabecalho(linhas))
  // Formato que o código não reconhece: a IA olha uma amostra e diz qual
  // coluna é o quê (centavos); o código copia todas as linhas.
  if (!res) {
    try {
      const { receita, uso } = await lerReceitaDoArquivo({ sistema, amostra: amostraDoArquivo(linhas) })
      somar(uso)
      res = serve(receita)
    } catch (e) {
      if (!(e instanceof ErroIa)) console.error('[bm2] clientes, receita:', e)
    }
  }
  if (!res) {
    await registrar(false)
    return NextResponse.json({
      error: 'Não consegui ler as linhas deste relatório. Use o relatório de atendimentos ou de faturamento com o nome do cliente em cada linha, em Excel, CSV ou PDF.',
    }, { status: 422 })
  }

  // Produto ou serviço: pela IA (barato) e, se ela não estiver ligada, pelo nome.
  let tipos = new Map<string, TipoItem>()
  if (res.itensSemTipo.length > 0) {
    try {
      const c = await classificarItens(res.itensSemTipo)
      somar(c.uso)
      tipos = c.tipos
    } catch (e) {
      if (!(e instanceof ErroIa)) console.error('[bm2] clientes, itens:', e)
    }
    for (const n of res.itensSemTipo) if (!tipos.has(normalizar(n))) tipos.set(normalizar(n), tipoPeloNome(n))
  }

  const hojeIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  const visitas = visitasDasLinhas(res.linhas, tipos, equipe, hojeIso)
  if (visitas.length === 0) {
    await registrar(false)
    return NextResponse.json({
      error: 'Este relatório não traz o nome dos clientes. Exporte o relatório de atendimentos ou de faturamento que mostra o cliente em cada linha.',
    }, { status: 422 })
  }
  // Trava: os serviços de cada barbeiro nas linhas têm de bater com o quadro
  // de resumo do relatório. Se não batem, a leitura trocou barbeiros e as
  // visitas iriam para o barbeiro errado: não guarda nada.
  const trava = foraDoQuadro(res.linhas, tipos, equipe, (lido.resumos ?? []).flatMap((r) => r.entidades))
  if (trava.length) {
    console.error('[bm2] clientes, leitura não bate com o quadro de resumo:', trava.map((t) => `${t.nome} ${t.linhas}/${t.quadro}`).join('; '))
    await registrar(false)
    const nomes = trava.map((t) => t.nome.split(' ')[0])
    return NextResponse.json({
      error: `Não guardei este arquivo: os atendimentos de ${nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0]} não bateram com o quadro de resumo do próprio relatório. Mande o arquivo para o suporte do BarberMeta conferir.`,
    }, { status: 422 })
  }
  try {
    await guardarVisitas(createAdminClient(), b.id, res.linhas, tipos, equipe, hojeIso)
  } catch (e) {
    console.error('[bm2] clientes, gravar:', e)
    await registrar(false)
    return NextResponse.json({ error: 'Não deu para guardar agora. Tente de novo.' }, { status: 500 })
  }
  await registrar(true)

  let inicio = visitas[0].data
  let fim = visitas[0].data
  const clientes = new Set<string>()
  const assinantes = new Set<string>()
  for (const v of visitas) {
    if (v.data < inicio) inicio = v.data
    if (v.data > fim) fim = v.data
    clientes.add(v.chave)
    if (v.assinatura) assinantes.add(v.chave)
  }
  return NextResponse.json({ visitas: visitas.length, clientes: clientes.size, assinantes: assinantes.size, inicio, fim })
}
