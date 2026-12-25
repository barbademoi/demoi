import { NextResponse } from 'next/server'
import { valorBase, mostraFaturamento, mostraComissao } from '@/lib/modoMeta'
import { lerLancamento, lerReceitaDoArquivo, classificarItens, ErroIa, type UsoIa } from '@/lib/bm2/ia'
import { quemEhDonoBm2, usosHoje, registrarUsoIa, LIMITE_DIARIO } from '@/lib/bm2/servidor'
import { lerArquivoDoSistema, type ArquivoLido } from '@/lib/bm2/arquivoSistema'
import { dividirEmPartes, MAX_PARTES, type ParteLida, type TotalParte } from '@/lib/bm2/arquivoPartes'
import {
  amostraDoArquivo, aplicarReceita, parteDaReceita, receitaPeloCabecalho, periodoDoTexto,
  COBERTURA_MINIMA, LINHAS_MINIMAS, type ReceitaArquivo, type TipoItem, type LinhaLida,
} from '@/lib/bm2/arquivoReceita'
import { parteDoResumo, textoDoResumo } from '@/lib/bm2/arquivoResumo'
import { createAdminClient } from '@/lib/supabase/admin'
import { guardarVisitas, lerVisitas } from '@/lib/bm2/clientesServidor'
import { linhasDasVisitas, partesDoRelatorio } from '@/lib/bm2/partesFaturamento'
import { cicloAtual, hojeBrasil } from '@/lib/ciclo'
import { guardarPartesPendentes } from '@/lib/bm2/partesServidor'
import { ehExtraDaBarbearia } from '@/lib/bm2/turboServidor'
import { prepararExtrasDoRelatorio, descartarExtrasPendentes, type ResumoExtras } from '@/lib/bm2/turboServidor'
import { foraDoQuadro, type ForaDoQuadro } from '@/lib/bm2/turbo'

/**
 * BarberMeta 2.0 · lê o que o dono falou ou digitou, o print do sistema ou o
 * arquivo exportado dele (Excel, CSV ou PDF) e devolve os números por
 * barbeiro. Os números NÃO são gravados aqui: a tela mostra o que foi lido,
 * o dono confere e salva pelo lançamento de sempre. Do arquivo com o nome
 * dos clientes, só as visitas vão para bm2_visitas (o gerente usa para os
 * clientes atrasados, clube e combo; o dono pode apagar em Configurações).
 *
 * Relatório longo (uma linha por atendimento, 30+ páginas):
 *   1. A receita diz onde fica cada coluna: primeiro pelo cabeçalho da
 *      tabela, sem IA; se não der, a IA olha uma amostra. O código lê todas
 *      as linhas com ela (arquivoReceita). Volta `arquivoLido` e a tela soma.
 *   2. Se a receita não cobrir quase todas as linhas com valor, volta
 *      dividido em partes (`longo`) e a tela manda cada uma para
 *      /api/bm2/ler-parte.
 * Arquivo curto (até 250 linhas): se o cabeçalho da tabela servir, também
 * volta `arquivoLido` (soma exata no código); se não, a IA lê o texto todo.
 * Em todos os casos vai junto o quadro de resumo, quando há (`resumo`: no
 * PDF, lido pela posição na página; na planilha, pelas células;
 * arquivoResumo). É dele que saem o faturamento bruto (com as assinaturas)
 * e a comissão de cada um.
 * O arquivo conta como uma leitura do dia.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Foto já reduzida no aparelho cabe folgada; acima disso é engano ou abuso. */
const MAX_BASE64 = 3_500_000
/** Arquivo: uns 3,2 MB (o corpo do pedido na Vercel vai até 4,5 MB). */
const MAX_BASE64_ARQUIVO = 4_400_000

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })

  let corpo: {
    tipo?: string; texto?: string; imagem?: { base64?: string; tipo?: string }; origem?: string; sistema?: string
    arquivo?: { base64?: string; nome?: string }
  }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }

  const ehFoto = corpo.tipo === 'foto'
  const ehArquivo = corpo.tipo === 'arquivo'
  const texto = String(corpo.texto ?? '').trim()
  const sistema = String(corpo.sistema ?? '').slice(0, 40)
  let arquivo: Exclude<ArquivoLido, { tipo: 'erro' }> | null = null
  const base64 = String(corpo.imagem?.base64 ?? '').replace(/^data:[^,]+,/, '')
  const tipoImagem = corpo.imagem?.tipo
  if (ehArquivo) {
    const b64 = String(corpo.arquivo?.base64 ?? '').replace(/^data:[^,]+,/, '')
    if (!b64) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
    if (b64.length > MAX_BASE64_ARQUIVO) {
      return NextResponse.json({ error: 'O arquivo passa de 3 MB. Exporte em Excel ou CSV (fica bem menor), ou um período menor.' }, { status: 413 })
    }
    const lido = await lerArquivoDoSistema(Buffer.from(b64, 'base64'))
    if (lido.tipo === 'erro') return NextResponse.json({ error: lido.mensagem }, { status: 400 })
    arquivo = lido
  } else if (ehFoto) {
    if (!base64) return NextResponse.json({ error: 'Faltou a foto.' }, { status: 400 })
    if (base64.length > MAX_BASE64) return NextResponse.json({ error: 'A foto ficou grande demais. Tente de novo.' }, { status: 413 })
    if (tipoImagem !== 'image/jpeg' && tipoImagem !== 'image/png' && tipoImagem !== 'image/webp') {
      return NextResponse.json({ error: 'Formato de foto não aceito.' }, { status: 400 })
    }
  } else if (texto.length < 3) {
    return NextResponse.json({ error: 'Fale ou escreva os números primeiro.' }, { status: 400 })
  }

  const { barbearia: b, db, userId } = quem
  if ((await usosHoje(b.id, 'leitura')) >= LIMITE_DIARIO.leitura) {
    return NextResponse.json({ error: 'Chegou no limite de leituras de hoje. Amanhã libera de novo; até lá, digite os números.' }, { status: 429 })
  }

  const { data: equipeRaw } = await db
    .from('barbeiros').select('id, nome').eq('barbearia_id', b.id).eq('ativo', true).order('nome')
  const equipe = ((equipeRaw ?? []) as { id: string; nome: string }[])
  if (equipe.length === 0) return NextResponse.json({ error: 'Nenhum barbeiro ativo.' }, { status: 400 })

  // Visitas dos clientes (quando o relatório traz o nome): vão para o gerente.
  const hojeIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  // Turbo de Vendas: os extras de cada barbeiro ficam guardados até o dono salvar.
  let vendas: ResumoExtras | null = null
  // De onde vem o faturamento (assinatura, avulso, extras, produtos): a leitura
  // nova troca a anterior; vira a conta do mês quando o dono salvar.
  if (arquivo) await guardarPartesPendentes(b.id, null).catch(() => {})
  const guardarPartes = async (linhas: LinhaLida[], tipos: Map<string, TipoItem>, quadro: TotalParte[] | null) => {
    try {
      const ehExtra = await ehExtraDaBarbearia(b.id).catch(() => null)
      await guardarPartesPendentes(b.id, partesDoRelatorio({ linhas, tipos, equipe, hojeIso, quadro, ehExtra }))
    } catch (e) {
      console.error('[bm2] partes do faturamento:', e)
    }
  }
  // Trava: os serviços de cada barbeiro lidos nas linhas têm de bater com o
  // quadro de resumo do próprio relatório. Se não batem, a leitura trocou
  // barbeiros e nada que sai das linhas muda (vendas, pontos, visitas, partes).
  let trava: ForaDoQuadro[] = []
  const aoLer = async (linhas: LinhaLida[], tipos: Map<string, TipoItem>) => {
    const entidadesQuadro = (arquivo && arquivo.tipo !== 'pdf' ? arquivo.resumos ?? [] : []).flatMap((r) => r.entidades)
    trava = foraDoQuadro(linhas, tipos, equipe, entidadesQuadro)
    if (trava.length) {
      console.error('[bm2] leitura não bate com o quadro de resumo:', trava.map((t) => `${t.nome} ${t.linhas}/${t.quadro}`).join('; '))
      await descartarExtrasPendentes(b.id).catch((e: unknown) => console.error('[turbo] descartar pendentes:', e))
      return
    }
    try {
      await guardarVisitas(createAdminClient(), b.id, linhas, tipos, equipe, hojeIso)
    } catch (e) {
      console.error('[bm2] visitas do arquivo:', e)
    }
    const quadro = arquivo && arquivo.tipo !== 'pdf' && arquivo.resumos?.length ? parteDoResumo(arquivo.resumos, equipe)?.totais ?? null : null
    await guardarPartes(linhas, tipos, quadro)
    try {
      vendas = await prepararExtrasDoRelatorio(b.id, linhas, tipos, equipe, hojeIso, entidadesQuadro)
    } catch (e) {
      console.error('[turbo] extras do arquivo:', e)
    }
  }

  // Quadro de resumo do começo do PDF (faturamento bruto e comissão de cada um).
  const resumo = arquivo && arquivo.tipo !== 'pdf' && arquivo.resumos?.length
    ? parteDoResumo(arquivo.resumos, equipe, arquivo.tipo === 'longo' ? periodoDoTexto(arquivo.linhas) : '')
    : null

  // Relatório longo: primeiro pela receita; se não der, em partes.
  if (arquivo?.tipo === 'longo') {
    const gasto = { modelo: '', entrada: 0, saida: 0 }
    const somar = (u: UsoIa) => { gasto.modelo = u.modelo; gasto.entrada += u.entrada; gasto.saida += u.saida }
    const usoGasto = (): UsoIa | null => (gasto.modelo ? { ...gasto } : null)

    const pelaReceita = await lerPelaReceita(arquivo.linhas, !arquivo.pdf, equipe, sistema, somar, { aoLer })
    if (pelaReceita) {
      await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_arquivo', uso: usoGasto(), ok: true })
      return NextResponse.json({
        arquivoLido: { parte: pelaReceita, resumo, paginas: arquivo.paginas, linhas: arquivo.linhas.length },
        vendas,
        trava: trava.length ? trava : undefined,
      })
    }

    const plano = dividirEmPartes(arquivo.linhas, equipe.map((p) => p.nome))
    if (plano.partes.length > MAX_PARTES) {
      await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_arquivo', uso: usoGasto(), ok: false })
      return NextResponse.json({ error: 'Esse arquivo é grande demais para ler de uma vez. Exporte um período menor.' }, { status: 413 })
    }
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_arquivo', uso: usoGasto(), ok: true })
    return NextResponse.json({
      longo: { ...plano, resumo, paginas: arquivo.paginas, linhas: arquivo.linhas.length },
    })
  }

  // Arquivo curto com cabeçalho de tabela (Data, Valor...): o código soma as
  // linhas, que é exato; a IA só entra se o cabeçalho não servir.
  if (arquivo?.tipo === 'tabela') {
    const gasto = { modelo: '', entrada: 0, saida: 0 }
    const somar = (u: UsoIa) => { gasto.modelo = u.modelo; gasto.entrada += u.entrada; gasto.saida += u.saida }
    const linhas = arquivo.texto.split('\n')
    const pelaReceita = await lerPelaReceita(linhas, !arquivo.pdf, equipe, sistema, somar, { soCabecalho: true, aoLer })
    if (pelaReceita) {
      await registrarUsoIa({
        barbeariaId: b.id, usuarioId: userId, tipo: 'ler_arquivo', uso: gasto.modelo ? { ...gasto } : null, ok: true,
      })
      return NextResponse.json({
        arquivoLido: { parte: pelaReceita, resumo, paginas: arquivo.paginas, linhas: linhas.length },
        vendas,
        trava: trava.length ? trava : undefined,
      })
    }
    // Só o resumo por profissional (sem linhas de atendimento): os números
    // já estão no quadro, não precisa da IA copiar.
    if (resumo && resumo.totais.some((t) => t.barbeiro_id && (t.faturamento || t.comissao))) {
      // O quadro não diz quanto dos serviços é extra nem quantas visitas foram
      // do clube: isso sai das visitas já guardadas no mês (do último
      // relatório com as linhas). Sem elas, os extras do mês zeravam.
      let doMes: LinhaLida[] = []
      try {
        const ciclo = cicloAtual(b.dia_fechamento ?? 1, hojeBrasil())
        const visitas = await lerVisitas(createAdminClient(), b.id, ciclo.inicioIso)
        doMes = linhasDasVisitas(visitas.filter((v) => v.data <= ciclo.fimIso && v.data <= hojeIso), equipe)
      } catch (e) {
        console.error('[bm2] visitas do mês para o quadro:', e)
      }
      await guardarPartes(doMes, new Map(), resumo.totais)
      await registrarUsoIa({
        barbeariaId: b.id, usuarioId: userId, tipo: 'ler_arquivo', uso: gasto.modelo ? { ...gasto } : null, ok: true,
      })
      return NextResponse.json({
        arquivoLido: { parte: resumo, resumo: null, paginas: arquivo.paginas, linhas: linhas.length },
      })
    }
  }

  const modo = b.modo_meta ?? 'comissao'
  const campos = {
    faturamento: mostraFaturamento(modo),
    comissao: mostraComissao(modo),
    principal: valorBase(b.modo_meta, b.base_meta),
  }

  const tipoUso = ehArquivo ? 'ler_arquivo' : ehFoto ? 'ler_foto' : 'ler_texto'
  let uso: UsoIa | null = null
  try {
    const r = await lerLancamento({
      equipe,
      campos,
      ...(arquivo
        ? {
            arquivo: arquivo.tipo === 'pdf'
              ? { sistema, pdfBase64: arquivo.base64 }
              : { sistema, tabela: resumo ? `${textoDoResumo(resumo)}\n\n${arquivo.texto}` : arquivo.texto },
          }
        : ehFoto
        ? {
            imagem: { base64, tipo: tipoImagem as 'image/jpeg' | 'image/png' | 'image/webp' },
            ...(corpo.origem === 'print' ? { print: { sistema } } : {}),
          }
        : { texto }),
    })
    uso = r.uso
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: tipoUso, uso, ok: true })
    return NextResponse.json({ leitura: r.leitura })
  } catch (e) {
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: tipoUso, uso, ok: false })
    if (e instanceof ErroIa) {
      const msg = e.motivo === 'sem_chave'
        ? 'A leitura por IA não está ligada. Digite os números.'
        : ehArquivo
          ? 'Não deu pra ler este arquivo. Confira se é o relatório por profissional do mês, ou mande o print.'
          : ehFoto
          ? 'Não deu pra ler este print. Confira se a lista aparece inteira, ou digite.'
          : 'Não deu pra entender agora. Tente de novo ou digite os números.'
      return NextResponse.json({ error: msg }, { status: 502 })
    }
    console.error('[bm2] erro na leitura:', e)
    return NextResponse.json({ error: 'Algo deu errado. Tente de novo.' }, { status: 500 })
  }
}

/**
 * Lê o relatório longo pela receita: a do cabeçalho da tabela (sem IA) e,
 * se ela não cobrir as linhas, a da IA. Devolve null quando nenhuma serve
 * (formato sem colunas fixas, ou cobertura baixa): aí vai em partes.
 */
async function lerPelaReceita(
  linhas: string[],
  completarFim: boolean,
  equipe: { id: string; nome: string }[],
  sistema: string,
  somar: (u: UsoIa) => void,
  opts: { soCabecalho?: boolean; aoLer?: (linhas: LinhaLida[], tipos: Map<string, TipoItem>) => Promise<void> } = {},
): Promise<ParteLida | null> {
  const serve = (r: ReceitaArquivo | null) => {
    if (!r) return null
    const res = aplicarReceita(linhas, r, { completarFim, equipe })
    return res.linhas.filter((l) => l.valor !== 0 || (l.comissao ?? 0) > 0).length >= LINHAS_MINIMAS && res.cobertura >= COBERTURA_MINIMA
      ? { receita: r, res }
      : null
  }
  try {
    let ok = serve(receitaPeloCabecalho(linhas))
    if (!ok && !opts.soCabecalho) {
      const { receita, uso } = await lerReceitaDoArquivo({ sistema, amostra: amostraDoArquivo(linhas) })
      somar(uso)
      ok = serve(receita)
    }
    if (!ok) return null
    let tipos = new Map<string, TipoItem>()
    if (ok.res.itensSemTipo.length > 0) {
      const c = await classificarItens(ok.res.itensSemTipo)
      somar(c.uso)
      tipos = c.tipos
    }
    if (opts.aoLer) await opts.aoLer(ok.res.linhas, tipos)
    return parteDaReceita(ok.res, ok.receita, equipe, tipos)
  } catch (e) {
    if (!(e instanceof ErroIa)) console.error('[bm2] receita do arquivo:', e)
    return null
  }
}
