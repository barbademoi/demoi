import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { emailEhAdminCortesia } from '@/lib/admin/cortesia'
import { loginEhBm2, ORIGEM_ADMIN2 } from '@/lib/bm2/acesso'

/**
 * Quem é o admin da Demôi Fire, no SERVIDOR.
 *
 * Duas portas:
 *   1. o e-mail do admin (o login de sempre, como antes);
 *   2. o ADMIN 2 do admin: o login do 2.0 que só a Central cria
 *      (`usuarios.origem = 'bm2_admin2'`) e que está na MESMA barbearia de um
 *      login com o e-mail do admin. É o que deixa o admin usar a Fire de
 *      dentro do 2.0 sem sair da conta.
 *
 * O admin 2 de qualquer outra barbearia não passa: a barbearia precisa ter
 * um login com o e-mail do admin. Erro de leitura conta como não.
 * `cache`: o layout, a página e o menu perguntam na mesma requisição.
 */
type Usuario = { id: string; email?: string | null; app_metadata?: Record<string, unknown> | null }

const admin2DoAdmin = cache(async (userId: string): Promise<boolean> => {
  try {
    const db = createAdminClient()
    const { data: eu } = await db.from('usuarios').select('barbearia_id, origem').eq('id', userId).maybeSingle()
    if (!eu?.barbearia_id || eu.origem !== ORIGEM_ADMIN2) return false
    const { data: daCasa } = await db.from('usuarios').select('id, email').eq('barbearia_id', eu.barbearia_id).neq('id', userId).limit(50)
    return ((daCasa ?? []) as { email: string | null }[]).some((u) => emailEhAdminCortesia(u.email))
  } catch {
    return false
  }
})

export async function usuarioEhAdminFire(user: Usuario | null | undefined): Promise<boolean> {
  if (!user) return false
  if (emailEhAdminCortesia(user.email)) return true
  if (!loginEhBm2(user)) return false
  return admin2DoAdmin(user.id)
}
