'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'

type Marca = 'operacao' | 'links' | 'oculto'

/** Marca (ou desmarca) um passo que o sistema não consegue conferir sozinho. */
export async function marcarPasso(chave: Marca, valor: boolean): Promise<{ ok: true } | { error: string }> {
  if (!['operacao', 'links', 'oculto'].includes(chave)) return { error: 'Passo inválido.' }
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { data } = await admin.from('bm2_barbearias').select('passos').eq('barbearia_id', quem.barbearia.id).maybeSingle()
  const passos = { ...((data?.passos ?? {}) as Record<string, boolean>), [chave]: !!valor }
  const { error } = await admin.from('bm2_barbearias').update({ passos }).eq('barbearia_id', quem.barbearia.id)
  if (error) {
    console.error('[bm2] marcar passo:', error)
    return { error: 'Não deu para salvar agora.' }
  }
  revalidatePath('/v2', 'layout')
  return { ok: true }
}
