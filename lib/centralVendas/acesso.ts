import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { loginEhBm2 } from '@/lib/bm2/acesso'

/**
 * A porta da Central Demôi Fire. Cada página chama de novo (o layout também
 * chama, mas layout e página rodam em paralelo: a página não pode contar com
 * o redirect do layout para não ler as vendas com a chave de serviço).
 * Entra o e-mail do admin e o admin 2 dele (o login do 2.0): ver adminFire.ts.
 */
export async function exigirAdminCentral(): Promise<{ id: string; email: string | null }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=%2Fadmin%2Fvendas')
  if (!(await usuarioEhAdminFire(user))) redirect(loginEhBm2(user) ? '/v2' : '/dashboard')
  return { id: user.id, email: user.email ?? null }
}
