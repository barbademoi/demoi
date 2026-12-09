import { NextResponse } from 'next/server'
import { responderPergunta, ErroIa, type UsoIa } from '@/lib/bm2/ia'
import { quemEhDonoBm2, usosHoje, registrarUsoIa, LIMITE_DIARIO } from '@/lib/bm2/servidor'
import { carregarPainelDaBarbearia } from '@/lib/bm2/dono'
import { montarContextoIa } from '@/lib/bm2/contextoIa'

/**
 * BarberMeta 2.0 · Pergunte. Monta os números da barbearia no servidor (os
 * mesmos do Hoje) e pede à IA uma resposta curta, com as fontes.
 * Não grava nada além do registro de uso.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })

  let corpo: { pergunta?: string; historico?: { pergunta?: string; resposta?: string }[] }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  const pergunta = String(corpo.pergunta ?? '').trim().slice(0, 500)
  if (pergunta.length < 3) return NextResponse.json({ error: 'Escreva a pergunta.' }, { status: 400 })
  const historico = (Array.isArray(corpo.historico) ? corpo.historico : [])
    .slice(-4)
    .map((h) => ({ pergunta: String(h?.pergunta ?? ''), resposta: String(h?.resposta ?? '') }))
    .filter((h) => h.pergunta && h.resposta)

  const { barbearia: b, db, userId } = quem
  if ((await usosHoje(b.id, 'pergunta')) >= LIMITE_DIARIO.pergunta) {
    return NextResponse.json({ error: 'Chegou no limite de perguntas de hoje. Amanhã libera de novo.' }, { status: 429 })
  }

  let uso: UsoIa | null = null
  try {
    const painel = await carregarPainelDaBarbearia(db, b)
    const dados = montarContextoIa(painel)
    const r = await responderPergunta({ pergunta, historico, dados })
    uso = r.uso
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'pergunta', uso, ok: true })
    return NextResponse.json(r.resposta)
  } catch (e) {
    await registrarUsoIa({ barbeariaId: b.id, usuarioId: userId, tipo: 'pergunta', uso, ok: false })
    if (e instanceof ErroIa) {
      const msg = e.motivo === 'sem_chave'
        ? 'O Pergunte ainda não está ligado.'
        : 'Não consegui responder agora. Tente de novo em instantes.'
      return NextResponse.json({ error: msg }, { status: 502 })
    }
    console.error('[bm2] erro no Pergunte:', e)
    return NextResponse.json({ error: 'Algo deu errado. Tente de novo.' }, { status: 500 })
  }
}
