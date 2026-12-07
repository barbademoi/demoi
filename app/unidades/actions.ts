'use server'

import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { trocarUnidadeBM } from '@/lib/unidadesBM/servidor'
import { destinoDaTrocaBM } from '@/lib/unidadesBM/regras'

/**
 * Entra numa unidade: confere que é do dono (lib/unidadesBM/servidor) e manda
 * para o painel dela, ou para o cadastro inicial se ela ainda não foi
 * configurada (o mesmo onboarding de conta nova, agora na unidade aberta).
 */
export async function entrarNaUnidade(barbeariaId: string, para?: string): Promise<{ ok: true; para: string } | { ok: false; erro: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, erro: 'Sua sessão acabou. Entre de novo.' }
  const r = await trocarUnidadeBM(user.id, String(barbeariaId ?? ''))
  if (!r.ok) return r
  const jar = cookies()
  revalidatePath('/', 'layout')
  if (r.configurar) {
    jar.set('onboarding_required', '1', { path: '/', httpOnly: true, sameSite: 'lax' })
    return { ok: true, para: '/onboarding/passo-1' }
  }
  jar.delete('onboarding_required')
  return { ok: true, para: destinoDaTrocaBM(para) }
}
