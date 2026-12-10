'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { recusarVenda } from '@/lib/tarefixModulo/vendas'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Tira da lista de abertos um pedido que não vai ser pago (fica como recusado, com o motivo). */
export async function descartarAbertoAcao(id: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user || !(await usuarioEhAdminFire(user))) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Pedido inválido.' }
  const r = await recusarVenda(id, 'checkout não pago (descartado na Demôi Fire)')
  revalidatePath('/admin/vendas', 'layout')
  revalidatePath('/v2/fire', 'layout')
  return r
}
