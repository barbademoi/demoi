import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerVisitas } from '@/lib/bm2/clientesServidor'
import TelaClientes from './TelaClientes'

export const dynamic = 'force-dynamic'

/** Clientes do dono: lido dos relatórios com o nome dos clientes. */
export default async function ClientesV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/clientes')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  const desde = new Date(Date.parse(`${hoje}T12:00:00Z`) - 180 * 86_400_000).toISOString().slice(0, 10)
  const admin = createAdminClient()
  const [visitas, { data: planos }] = await Promise.all([
    lerVisitas(admin, b.id, desde).catch(() => []),
    admin.from('bm2_clube').select('valor').eq('barbearia_id', b.id).gt('valor', 0).order('valor', { ascending: true }).limit(1),
  ])
  return <TelaClientes visitas={visitas} hoje={hoje} preco={Number(planos?.[0]?.valor) || null} />
}
