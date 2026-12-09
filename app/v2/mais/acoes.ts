'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { novoTokenTv } from '@/lib/bm2/tv'

type Res = { ok: true; token: string | null; valores: boolean } | { error: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gravar(patch: Record<string, unknown>): Promise<Res> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { data, error } = await admin
    .from('bm2_barbearias')
    .update(patch)
    .eq('barbearia_id', quem.barbearia.id)
    .select('tv_token, tv_mostrar_valores')
    .maybeSingle()
  if (error || !data) return { error: 'Não deu para salvar. Tente de novo.' }
  revalidatePath('/v2/mais')
  return { ok: true, token: data.tv_token ?? null, valores: !!data.tv_mostrar_valores }
}

/** Cria (ou troca) o link da TV. Trocar derruba o link antigo na hora. */
export async function gerarLinkTv(): Promise<Res> {
  return gravar({ tv_token: novoTokenTv() })
}

export async function desligarTv(): Promise<Res> {
  return gravar({ tv_token: null })
}

export async function mostrarValoresTv(mostrar: boolean): Promise<Res> {
  return gravar({ tv_mostrar_valores: !!mostrar })
}
