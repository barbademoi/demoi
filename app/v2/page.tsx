import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import TelaHoje from './TelaHoje'

export default async function HojeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  return <TelaHoje p={p} />
}
