import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDaBarbearia, lerBarbeariaPorId } from '@/lib/bm2/dono'
import { montarDadosTv, tokenTvValido } from '@/lib/bm2/tv'
import TelaTv from './TelaTv'
import TvDesligada from './TvDesligada'
import { metalValido } from '@/lib/bm2/metal'

/**
 * Modo TV. Lê com o cliente de serviço (não há login na TV): o token do
 * endereço aponta para UMA barbearia, e o pacote já sai filtrado (sem R$ se o
 * dono não liberou).
 */
export default async function PaginaTv({ params }: { params: { token: string } }) {
  if (!tokenTvValido(params.token)) notFound()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { data: cfg } = await admin
    .from('bm2_barbearias')
    .select('barbearia_id, tv_mostrar_valores, metal')
    .eq('tv_token', params.token)
    .maybeSingle()
  // Link trocado ou desligado: a TV mostra como conectar de novo (e esquece o link antigo).
  if (!cfg) return <TvDesligada />
  const b = await lerBarbeariaPorId(admin, cfg.barbearia_id)
  if (!b) return <TvDesligada />
  const painel = await carregarPainelDaBarbearia(admin, b)
  return (
    <div className="contents" data-b2-metal={metalValido(cfg.metal)}>
      <TelaTv token={params.token} dados={montarDadosTv(painel, !!cfg.tv_mostrar_valores)} />
    </div>
  )
}
