import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerDisparo } from '@/lib/bm2/disparosServidor'
import Fila from './Fila'

export const dynamic = 'force-dynamic'

/** A fila de um disparo: um cliente por vez, o WhatsApp abre com o texto pronto. */
export default async function FilaDisparo({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?proximo=/v2/clientes/mensagens/${params.id}`)
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound()
  const d = await lerDisparo(createAdminClient(), b.id, params.id)
  if (!d) notFound()
  return <Fila id={d.id} titulo={d.titulo} criadoEm={d.criadoEm} envios={d.envios} />
}
