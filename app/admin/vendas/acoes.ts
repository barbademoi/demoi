'use server'

/**
 * CENTRAL DE VENDAS · ações do admin.
 *
 * Toda ação confere de novo, no servidor, que quem chama é o admin: a página
 * redireciona, mas uma server action pode ser chamada direto.
 *
 * Só mexe em tarefix.vendas_externas (Hotmart e registradas à mão) e em
 * tarefix.produtos_avulsos. As vendas do checkout próprio têm o fluxo delas
 * (Acessos / painel do Tarefix) e aqui são só leitura.
 */

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { emailEhAdminCortesia } from '@/lib/admin/cortesia'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { validarProdutoAvulso, validarVendaManual, type StatusVenda } from '@/lib/centralVendas/regras'

type Resposta = { ok: true } | { ok: false; erro: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function ehAdmin(): Promise<boolean> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return Boolean(user && emailEhAdminCortesia(user.email))
}

export async function registrarVendaManual(dados: {
  produto?: string; produtoId?: string; cliente?: string; email?: string; whatsapp?: string
  valor?: string; status?: string; forma?: string; dia?: string; observacao?: string
}): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem acesso.' }
  const r = validarVendaManual(dados, new Date())
  if (!r.ok) return r
  const { error } = await createTarefixAdmin().from('vendas_externas').insert({ origem: 'manual', ...r.venda })
  if (error) return { ok: false, erro: 'Não consegui salvar. Tente de novo.' }
  revalidatePath('/admin/vendas')
  return { ok: true }
}

const STATUS_EDITAVEIS: StatusVenda[] = ['pago', 'pendente', 'reembolsado', 'cancelado', 'teste']

/** Corrige o status de uma venda da Hotmart ou registrada à mão (ex.: reembolso que não chegou). */
export async function mudarStatusVenda(id: string, status: StatusVenda): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem acesso.' }
  const real = id.startsWith('e:') ? id.slice(2) : ''
  if (!UUID.test(real)) return { ok: false, erro: 'Esta venda é do checkout próprio: mude pelo painel de Acessos.' }
  if (!STATUS_EDITAVEIS.includes(status)) return { ok: false, erro: 'Status inválido.' }
  const { error } = await createTarefixAdmin().from('vendas_externas').update({ status }).eq('id', real)
  if (error) return { ok: false, erro: 'Não consegui salvar.' }
  revalidatePath('/admin/vendas')
  return { ok: true }
}

/** Apaga uma venda registrada à mão (lançada errado). As da Hotmart não se apagam: mude o status. */
export async function excluirVendaManual(id: string): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem acesso.' }
  const real = id.startsWith('e:') ? id.slice(2) : ''
  if (!UUID.test(real)) return { ok: false, erro: 'Venda inválida.' }
  const { data, error } = await createTarefixAdmin().from('vendas_externas').delete().eq('id', real).eq('origem', 'manual').select('id')
  if (error) return { ok: false, erro: 'Não consegui apagar.' }
  if (!data?.length) return { ok: false, erro: 'Só dá para apagar venda registrada à mão.' }
  revalidatePath('/admin/vendas')
  return { ok: true }
}

export async function salvarProdutoAvulso(dados: {
  id?: string; nome?: string; slug?: string; descricao?: string; preco?: string; checkout?: boolean; ativo?: boolean
}): Promise<Resposta> {
  if (!(await ehAdmin())) return { ok: false, erro: 'Sem acesso.' }
  const r = validarProdutoAvulso(dados)
  if (!r.ok) return r
  const db = createTarefixAdmin()
  const linha = { ...r.produto, atualizado_em: new Date().toISOString() }
  const { error } = dados.id && UUID.test(dados.id)
    ? await db.from('produtos_avulsos').update(linha).eq('id', dados.id)
    : await db.from('produtos_avulsos').insert(linha)
  if (error) {
    if ((error as { code?: string }).code === '23505') return { ok: false, erro: 'Já existe um produto com esse endereço. Mude o nome.' }
    return { ok: false, erro: 'Não consegui salvar o produto.' }
  }
  revalidatePath('/admin/vendas')
  return { ok: true }
}
