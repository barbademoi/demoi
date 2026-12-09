import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarRetroDoBarbeiro } from '@/lib/bm2/retroBarbeiro'
import { lerMesParam } from '@/lib/bm2/retrospectiva'
import { cartaoMesBarbeiro } from '@/lib/bm2/textosRetro'
import { NOMES_NIVEL } from '@/lib/bm2/conquistas'
import { respostaImagemRetro } from '@/lib/bm2/imagemRetro'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** Imagem dos stories da Retrospectiva do barbeiro (o código do link é o segredo). */
export async function GET(req: NextRequest, { params }: { params: { codigo: string } }) {
  const r = await carregarRetroDoBarbeiro(createAdminClient(), params.codigo, lerMesParam(req.nextUrl.searchParams.get('m')))
  if (r.tipo !== 'ok' || !r.linha) return new Response('Não encontrado.', { status: 404 })
  return respostaImagemRetro(cartaoMesBarbeiro(r.retro, r.linha, r.barbearia.nome, r.mostrarPosicao, { nivel: r.nivel.nivel !== 'novo' ? NOMES_NIVEL[r.nivel.nivel] : null, medalhas: r.medalhas }), req.nextUrl.origin)
}
