'use server'

import { revalidatePath } from 'next/cache'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { ligarTurbo, trocarServicoDoExtra } from '@/lib/bm2/turboServidor'

export async function ligarTurboV2(): Promise<{ ok: true } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  const r = await ligarTurbo(quem.barbearia.id)
  if (!r.ok) return r
  revalidatePath('/v2/extrafix/turbo')
  return { ok: true }
}

export async function trocarServicoV2(catalogoId: string, servicoChave: string | null): Promise<{ ok: true } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  if (typeof catalogoId !== 'string' || !/^[0-9a-f-]{36}$/i.test(catalogoId)) return { ok: false, erro: 'Extra inválido.' }
  const chave = typeof servicoChave === 'string' && servicoChave.trim() ? servicoChave.trim().slice(0, 120) : null
  if (!(await trocarServicoDoExtra(quem.barbearia.id, catalogoId, chave))) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath('/v2/extrafix/turbo')
  return { ok: true }
}
