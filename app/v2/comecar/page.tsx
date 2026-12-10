import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { lerPassos } from '@/lib/bm2/passos'
import ListaPassos from './ListaPassos'

export const metadata = { title: 'Primeiros passos · BarberMeta 2.0' }

export default async function ComecarV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/comecar')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const r = await lerPassos(createAdminClient(), p.barbearia.id, {
    temMetaNoMes: p.casa.situacao.temMeta || p.equipe.some((b) => b.situacao.temMeta),
    lancouNoMes: !!p.casa.ultimoLancamento,
  })
  return <ListaPassos r={r} />
}
