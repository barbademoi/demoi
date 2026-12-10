import { NextResponse } from 'next/server'
import { lerParteDoArquivo, ErroIa, type UsoIa } from '@/lib/bm2/ia'
import { quemEhDonoBm2, usosHoje, registrarUsoIa, LIMITE_DIARIO } from '@/lib/bm2/servidor'
import { CHARS_POR_PARTE, MAX_PARTES } from '@/lib/bm2/arquivoPartes'

/**
 * BarberMeta 2.0 · lê UMA parte de um relatório longo (lib/bm2/arquivoPartes).
 * A tela chama uma vez por parte, poucas de cada vez, e soma tudo no fim.
 * A IA só copia os valores de cada linha; não grava nada.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })

  let corpo: { texto?: string; cabecalho?: string; contexto?: string; sistema?: string; indice?: number; total?: number }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  const texto = String(corpo.texto ?? '')
  const total = Math.trunc(Number(corpo.total) || 0)
  const indice = Math.trunc(Number(corpo.indice) || 0)
  if (!texto.trim()) return NextResponse.json({ error: 'Parte vazia.' }, { status: 400 })
  if (texto.length > CHARS_POR_PARTE + 2_000) return NextResponse.json({ error: 'Parte grande demais.' }, { status: 413 })
  if (total < 1 || total > MAX_PARTES || indice < 1 || indice > total) {
    return NextResponse.json({ error: 'Parte inválida.' }, { status: 400 })
  }

  const { barbearia: b, db, userId } = quem
  if ((await usosHoje(b.id, 'parte')) >= LIMITE_DIARIO.parte) {
    return NextResponse.json({ error: 'Chegou no limite de leitura de arquivos de hoje. Amanhã libera de novo.' }, { status: 429 })
  }

  const { data: equipeRaw } = await db
    .from('barbeiros').select('id, nome').eq('barbearia_id', b.id).eq('ativo', true).order('nome')
  const equipe = ((equipeRaw ?? []) as { id: string; nome: string }[])
  if (equipe.length === 0) return NextResponse.json({ error: 'Nenhum barbeiro ativo.' }, { status: 400 })

  let uso: UsoIa | null = null
  try {
    const r = await lerParteDoArquivo({
      equipe,
      sistema: String(corpo.sistema ?? '').slice(0, 40),
      cabecalho: String(corpo.cabecalho ?? ''),
      contexto: String(corpo.contexto ?? ''),
      texto,
      indice,
      total,
    })
    uso = r.uso
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_parte', uso, ok: true })
    return NextResponse.json({ parte: r.parte })
  } catch (e) {
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'ler_parte', uso, ok: false })
    if (e instanceof ErroIa) {
      const msg = e.motivo === 'sem_chave' ? 'A leitura por IA não está ligada.' : 'Não deu pra ler esta parte do arquivo.'
      return NextResponse.json({ error: msg, tentarDeNovo: e.motivo === 'api' }, { status: 502 })
    }
    console.error('[bm2] erro na leitura da parte:', e)
    return NextResponse.json({ error: 'Algo deu errado nesta parte.', tentarDeNovo: true }, { status: 500 })
  }
}
