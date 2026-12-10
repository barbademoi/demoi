import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { listarUnidadesBMAdmin } from '@/lib/unidadesBM/servidor'
import AdminUnidadesClient from './AdminUnidadesClient'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'

export const metadata = { title: 'Admin · Unidades do BarberMeta' }
export const dynamic = 'force-dynamic'

/**
 * JUNTAR UNIDADES · o dono que comprou um acesso para cada barbearia chama no
 * WhatsApp e o admin junta aqui: a barbearia da outra conta vira unidade do
 * login principal (lib/unidadesBM/servidor). Embaixo, as unidades extras que
 * já existem (compradas, vinculadas ou dadas).
 */
export default async function AdminUnidadesPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: eu } = await (supabase as any).from('usuarios').select('role').eq('id', user.id).single()
  if (eu?.role !== 'admin' && !(await usuarioEhAdminFire(user))) redirect('/dashboard')
  const unidades = await listarUnidadesBMAdmin(createAdminClient())
  return <AdminUnidadesClient unidades={unidades} />
}
