import { NextRequest } from 'next/server'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { carregarRetroMes, carregarRetroAno, cicloAnterior, lerMesParam } from '@/lib/bm2/retrospectiva'
import { cartaoMesDono, cartaoAnoDono } from '@/lib/bm2/textosRetro'
import { respostaImagemRetro } from '@/lib/bm2/imagemRetro'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** Imagem dos stories da Retrospectiva do dono (mês ou ano). */
export async function GET(req: NextRequest) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return new Response(quem.erro, { status: quem.status })
  const { barbearia: b, db } = quem
  const q = req.nextUrl.searchParams
  const ano = Number(q.get('ano'))
  if (Number.isInteger(ano) && ano >= 2020 && ano <= 2100) {
    const r = await carregarRetroAno(db, b, ano)
    return respostaImagemRetro(cartaoAnoDono(r, b.nome), req.nextUrl.origin)
  }
  const ref = lerMesParam(q.get('m')) ?? (() => { const c = cicloAnterior(b.dia_fechamento ?? 1); return { mes: c.mesRef, ano: c.anoRef } })()
  const r = await carregarRetroMes(db, b, ref.mes, ref.ano)
  return respostaImagemRetro(cartaoMesDono(r, b.nome), req.nextUrl.origin)
}
