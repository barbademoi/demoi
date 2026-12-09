import { NextResponse } from 'next/server'
import { valorBase, mostraFaturamento, mostraComissao } from '@/lib/modoMeta'
import { lerLancamento, ErroIa, type UsoIa } from '@/lib/bm2/ia'
import { quemEhDonoBm2, usosHoje, registrarUsoIa, LIMITE_DIARIO } from '@/lib/bm2/servidor'

/**
 * BarberMeta 2.0 · lê o que o dono falou, digitou ou fotografou e devolve os
 * números por barbeiro. NÃO grava nada: a tela mostra o que foi lido, o dono
 * confere e salva pelo lançamento de sempre.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Foto já reduzida no aparelho cabe folgada; acima disso é engano ou abuso. */
const MAX_BASE64 = 3_500_000

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })

  let corpo: { tipo?: string; texto?: string; imagem?: { base64?: string; tipo?: string }; origem?: string; sistema?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }

  const ehFoto = corpo.tipo === 'foto'
  const texto = String(corpo.texto ?? '').trim()
  const base64 = String(corpo.imagem?.base64 ?? '').replace(/^data:[^,]+,/, '')
  const tipoImagem = corpo.imagem?.tipo
  if (ehFoto) {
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

  const modo = b.modo_meta ?? 'comissao'
  const campos = {
    faturamento: mostraFaturamento(modo),
    comissao: mostraComissao(modo),
    principal: valorBase(b.modo_meta, b.base_meta),
  }

  let uso: UsoIa | null = null
  try {
    const r = await lerLancamento({
      equipe,
      campos,
      ...(ehFoto
        ? {
            imagem: { base64, tipo: tipoImagem as 'image/jpeg' | 'image/png' | 'image/webp' },
            ...(corpo.origem === 'print' ? { print: { sistema: String(corpo.sistema ?? '').slice(0, 40) } } : {}),
          }
        : { texto }),
    })
    uso = r.uso
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: ehFoto ? 'ler_foto' : 'ler_texto', uso, ok: true })
    return NextResponse.json({ leitura: r.leitura })
  } catch (e) {
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: ehFoto ? 'ler_foto' : 'ler_texto', uso, ok: false })
    if (e instanceof ErroIa) {
      const msg = e.motivo === 'sem_chave'
        ? 'A leitura por IA não está ligada. Digite os números.'
        : ehFoto
          ? 'Não deu pra ler esta foto. Tente com mais luz, a folha inteira na tela, ou digite.'
          : 'Não deu pra entender agora. Tente de novo ou digite os números.'
      return NextResponse.json({ error: msg }, { status: 502 })
    }
    console.error('[bm2] erro na leitura:', e)
    return NextResponse.json({ error: 'Algo deu errado. Tente de novo.' }, { status: 500 })
  }
}
