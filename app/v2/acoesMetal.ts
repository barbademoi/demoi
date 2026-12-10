'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { METAIS, type Metal } from '@/lib/bm2/metal'

/** Grava o metal do visual (vale para o dono, os barbeiros e a TV). */
export async function salvarMetal(metal: Metal): Promise<{ ok: true } | { error: string }> {
  if (!(METAIS as readonly string[]).includes(metal)) return { error: 'Metal inválido.' }
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { error } = await admin.from('bm2_barbearias').update({ metal }).eq('barbearia_id', quem.barbearia.id)
  if (error) {
    console.error('[bm2] salvar metal:', error)
    return { error: 'Não deu para salvar agora. Tente de novo.' }
  }
  revalidatePath('/v2', 'layout')
  revalidatePath('/b2', 'layout')
  return { ok: true }
}
