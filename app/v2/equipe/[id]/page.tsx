import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import TelaBarbeiroDono from './TelaBarbeiroDono'

export default async function BarbeiroV2({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/equipe')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const b = p.equipe.find((x) => x.id === params.id)
  if (!b) notFound()
  return <TelaBarbeiroDono p={p} b={b} />
}
