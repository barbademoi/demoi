'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { rodarGerente } from '@/lib/bm2/gerenteServidor'

/** Gera agora as mensagens de hoje (as mesmas das 9h05), sem aviso no celular. */
export async function gerarHoje(): Promise<{ ok: true; novas: number } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  try {
    const r = await rodarGerente(createAdminClient(), quem.barbearia.id, { push: false })
    revalidatePath('/v2/gerente')
    revalidatePath('/v2')
    return { ok: true, novas: r.novas }
  } catch (e) {
    console.error('[bm2] erro ao gerar as mensagens de hoje:', e)
    return { ok: false, erro: 'Não deu para gerar agora. Tente de novo em instantes.' }
  }
}
