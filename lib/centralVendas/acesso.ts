import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { emailEhAdminCortesia } from '@/lib/admin/cortesia'

/**
 * A porta da Central Demôi Fire. Cada página chama de novo (o layout também
 * chama, mas layout e página rodam em paralelo: a página não pode contar com
 * o redirect do layout para não ler as vendas com a chave de serviço).
 */
export async function exigirAdminCentral(): Promise<{ id: string; email: string | null }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=%2Fadmin%2Fvendas')
  if (!emailEhAdminCortesia(user.email)) redirect('/dashboard')
  return { id: user.id, email: user.email ?? null }
}
