'use server'

import { createClient } from '@/lib/supabase/server'
import { appsDaConta } from './conta'
import type { AppsDaConta } from './regras'

/** Para os componentes do navegador (menu do BarberMeta): o que a conta logada tem. */
export async function meusApps(): Promise<AppsDaConta | null> {
  const {
    data: { user },
  } = await createClient().auth.getUser()
  if (!user) return null
  try {
    return await appsDaConta(user.id)
  } catch {
    return null
  }
}
