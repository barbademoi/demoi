'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { novoTokenTv } from '@/lib/bm2/tv'
import { normalizarCodigoTv, codigoExpirado } from '@/lib/bm2/tvCodigo'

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

/**
 * Conecta a TV que está mostrando um código em barbermeta.com.br/tv.
 * Cria o link da TV se ainda não existe. A TV percebe em até 3 segundos.
 */
export async function conectarTv(entrada: string): Promise<Res> {
  const codigo = normalizarCodigoTv(entrada)
  if (!codigo) return { error: 'O código tem 6 letras e números, igual aparece na TV.' }
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { data: linha } = await admin
    .from('bm2_tv_pareamento')
    .select('codigo, barbearia_id, criado_em')
    .eq('codigo', codigo)
    .maybeSingle()
  if (!linha || codigoExpirado(linha.criado_em)) {
    return { error: 'Código não encontrado ou vencido. Recarregue a página na TV para ver um novo.' }
  }
  if (linha.barbearia_id && linha.barbearia_id !== quem.barbearia.id) {
    return { error: 'Esse código já foi usado. Recarregue a página na TV para ver um novo.' }
  }
  const { data: cfg } = await admin
    .from('bm2_barbearias')
    .select('tv_token, tv_mostrar_valores')
    .eq('barbearia_id', quem.barbearia.id)
    .maybeSingle()
  let token: string | null = cfg?.tv_token ?? null
  if (!token) {
    const r = await gravar({ tv_token: novoTokenTv() })
    if ('error' in r) return r
    token = r.token
  }
  const { error } = await admin
    .from('bm2_tv_pareamento')
    .update({ barbearia_id: quem.barbearia.id, conectado_em: new Date().toISOString() })
    .eq('codigo', codigo)
  if (error) return { error: 'Não deu para conectar. Tente de novo.' }
  revalidatePath('/v2/mais')
  return { ok: true, token, valores: !!cfg?.tv_mostrar_valores }
}
