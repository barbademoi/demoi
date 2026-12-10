'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { centavosDoTexto } from '@/lib/centralVendas/regras'

type Resposta = { ok: true } | { ok: false; erro: string }

/**
 * A meta de faturamento do mês da Demôi Fire (os anéis do /v2/fire).
 * Texto vazio tira a meta (os anéis voltam a comparar com o mês passado).
 */
export async function salvarMetaFire(texto: string): Promise<Resposta> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user || !(await usuarioEhAdminFire(user))) return { ok: false, erro: 'Sem acesso.' }
  const limpo = String(texto ?? '').trim()
  let centavos: number | null = null
  if (limpo) {
    centavos = centavosDoTexto(limpo)
    if (centavos === null || centavos < 100 || centavos > 100_000_000_000) return { ok: false, erro: 'Digite um valor em reais, por exemplo 15000.' }
  }
  const { error } = await createTarefixAdmin()
    .from('central_config')
    .upsert({ id: 1, meta_mensal_centavos: centavos, atualizado_em: new Date().toISOString() }, { onConflict: 'id' })
  if (error) return { ok: false, erro: 'Não consegui salvar a meta.' }
  revalidatePath('/v2/fire')
  return { ok: true }
}
