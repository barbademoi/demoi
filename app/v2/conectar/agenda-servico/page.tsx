import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { linkDaLojaAgenda } from '@/lib/bm2/extensao'
import ConteudoConectar from './Conteudo'

export const metadata = { title: 'Conectar o Agenda Serviço · BarberMeta 2.0' }

export default async function ConectarAgendaServico() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/conectar/agenda-servico')
  return <ConteudoConectar loja={linkDaLojaAgenda()} />
}
