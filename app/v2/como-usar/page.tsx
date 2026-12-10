import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import GuiaComoUsar from './Guia'

export const metadata = { title: 'Como usar · BarberMeta 2.0' }

export default async function ComoUsarV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/como-usar')
  return <GuiaComoUsar />
}
