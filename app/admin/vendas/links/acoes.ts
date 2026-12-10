'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { validarLink } from '@/lib/centralVendas/links'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type Resposta = { ok: true; codigo?: string } | { ok: false; erro: string }

async function ehAdmin(): Promise<boolean> {
  const { data: { user } } = await createClient().auth.getUser()
  return !!user && (await usuarioEhAdminFire(user))
}

/** Cria um link curto. O código não muda depois (já pode estar postado por aí). */
export async function criarLinkAcao(d: { nome: string; codigo: string; destino: string; canal: string }): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem permissão.' }
  const v = validarLink(d)
  if (!v.ok) return v
  const { error } = await createTarefixAdmin().from('links').insert(v.dados)
  if (error) {
    if ((error as { code?: string }).code === '23505') return { ok: false, erro: `Já existe um link com o código "${v.dados.codigo}". Escolha outro.` }
    console.error('[links] criar:', error.message)
    return { ok: false, erro: 'Não consegui criar o link. Tente de novo.' }
  }
  revalidatePath('/admin/vendas/links')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true, codigo: v.dados.codigo }
}

/** Troca nome, destino e canal (o código fica). */
export async function editarLinkAcao(id: string, d: { nome: string; destino: string; canal: string }): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Link inválido.' }
  const v = validarLink({ ...d, codigo: 'xx' })
  if (!v.ok) return v
  const { nome, destino, canal } = v.dados
  const { error } = await createTarefixAdmin().from('links').update({ nome, destino, canal }).eq('id', id)
  if (error) {
    console.error('[links] editar:', error.message)
    return { ok: false, erro: 'Não consegui salvar. Tente de novo.' }
  }
  revalidatePath('/admin/vendas/links')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true }
}

/** Arquivar tira da lista principal; o link continua levando ao destino e contando. */
export async function arquivarLinkAcao(id: string, ativo: boolean): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Link inválido.' }
  const { error } = await createTarefixAdmin().from('links').update({ ativo }).eq('id', id)
  if (error) return { ok: false, erro: 'Não consegui salvar. Tente de novo.' }
  revalidatePath('/admin/vendas/links')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true }
}
