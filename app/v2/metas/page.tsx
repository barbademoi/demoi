import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import TelaMetas from './TelaMetas'

export default async function MetasV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/metas')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  return <TelaMetas p={p} />
}
