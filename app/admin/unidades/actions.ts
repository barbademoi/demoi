'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { vincularContaComoUnidadeBM, type VinculoBM } from '@/lib/unidadesBM/servidor'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'

async function assertAdmin(): Promise<boolean> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data } = await (supabase as any).from('usuarios').select('role').eq('id', user.id).single()
  return data?.role === 'admin' || (await usuarioEhAdminFire(user))
}

/** Junta a barbearia de outra conta no login principal (lib/unidadesBM/servidor). */
export async function vincularUnidade(emailPrincipal: string, emailUnidade: string): Promise<({ ok: true } & VinculoBM) | { ok: false; erro: string }> {
  if (!(await assertAdmin())) return { ok: false, erro: 'Sem permissão.' }
  const r = await vincularContaComoUnidadeBM(createAdminClient(), { emailPrincipal: String(emailPrincipal ?? ''), emailUnidade: String(emailUnidade ?? '') })
  if (r.ok) revalidatePath('/admin/unidades')
  return r
}
