'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { apagarVisitas } from '@/lib/bm2/clientesServidor'

/** Apaga as visitas dos clientes guardadas da barbearia do dono. */
export async function apagarClientes(): Promise<{ ok: boolean; erro?: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, erro: 'Entre de novo.' }
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) return { ok: false, erro: 'Barbearia não encontrada.' }
  try {
    await apagarVisitas(createAdminClient(), b.id)
  } catch {
    return { ok: false, erro: 'Não deu para apagar agora. Tente de novo.' }
  }
  revalidatePath('/v2/clientes')
  return { ok: true }
}
