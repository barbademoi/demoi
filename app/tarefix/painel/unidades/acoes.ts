'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, listarUnidades } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { validarNomeUnidade } from '@/lib/tarefix/unidades'
import { criarUnidade } from '@/lib/tarefix/unidadesServidor'
import { ehAdmin } from '@/lib/tarefix/acessos'

const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0

/**
 * Cria uma unidade sem pagar — só o administrador (o dono compra a unidade
 * extra por R$ 47 no checkout; a liberação cria a unidade sozinha).
 * `copiar` traz as funções e o catálogo do Extrafix da barbearia aberta.
 * Devolve o id; a tela abre a unidade pela rota /tarefix/u/[id].
 */
export async function adicionarUnidade(dados: { nome: string; copiar: boolean }): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'A unidade extra é paga por ano (R$ 47 com um app, R$ 67 com os dois). Use o botão de pagar.' }
  const r = await criarUnidade({ principalId: s.principalId, nome: dados?.nome, copiar: !!dados?.copiar, copiarDe: s.empresa.id })
  if (!r.ok) return r
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true, id: r.id }
}

/** Renomeia uma barbearia do dono (a principal ou uma unidade). */
export async function renomearUnidade(dados: { id: string; nome: string }): Promise<{ ok: true } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const v = validarNomeUnidade(dados?.nome)
  if (!v.ok) return v
  const db = createTarefixAdmin()
  const lista = await listarUnidades(s.principalId, db)
  if (!lista.some((u) => u.id === dados.id)) return { ok: false, erro: 'Unidade não encontrada.' }
  if (lista.some((u) => u.id !== dados.id && igual(u.nome, v.nome))) return { ok: false, erro: 'Você já tem uma barbearia com esse nome.' }
  const { error } = await db.from('empresas').update({ nome: v.nome }).eq('id', dados.id)
  if (error) return { ok: false, erro: error.message }
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}
