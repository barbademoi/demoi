'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, listarUnidades } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { LIMITE_UNIDADES, validarNomeUnidade } from '@/lib/tarefix/unidades'

const NIVEIS_PADRAO = [
  { percentual: 90, premio: 'R$ 50' },
  { percentual: 100, premio: 'R$ 100' },
]

const igual = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0

/**
 * Cria uma unidade (outra barbearia do mesmo dono), grátis: ela nasce com os
 * produtos da principal (gatilho no banco) e equipe, tarefas e vendas próprias.
 * `copiar` traz as funções e o catálogo do Extrafix da barbearia aberta.
 * Devolve o id; a tela abre a unidade pela rota /tarefix/u/[id].
 */
export async function adicionarUnidade(dados: { nome: string; copiar: boolean }): Promise<{ ok: true; id: string } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const v = validarNomeUnidade(dados?.nome)
  if (!v.ok) return v

  const db = createTarefixAdmin()
  const lista = await listarUnidades(s.principalId, db)
  if (lista.length >= LIMITE_UNIDADES) return { ok: false, erro: `Limite de ${LIMITE_UNIDADES} barbearias por conta. Fale com o suporte.` }
  if (lista.some((u) => igual(u.nome, v.nome))) return { ok: false, erro: 'Você já tem uma barbearia com esse nome.' }

  const { data: p } = await db.from('empresas').select('*').eq('id', s.principalId).single()
  if (!p) return { ok: false, erro: 'Barbearia principal não encontrada.' }
  const origem = s.empresa // a aberta agora: de onde copiar funções e catálogo

  const { data: nova, error } = await db
    .from('empresas')
    .insert({
      nome: v.nome,
      matriz_id: s.principalId,
      criado_por: p.criado_por ?? null,
      logo_url: p.logo_url ?? null,
      horario_fechamento: origem.horario_fechamento,
      tom_mensagens: origem.tom_mensagens,
      liberar_continuas_min: origem.liberar_continuas_min,
      ...(origem.push_tipos ? { push_tipos: origem.push_tipos } : {}),
      ...(dados.copiar
        ? {
            clube: origem.clube ?? null,
            clube_desconto_pct: origem.clube_desconto_pct ?? 0,
            clube_desconto_produtos_pct: origem.clube_desconto_produtos_pct ?? null,
          }
        : {}),
    })
    .select('id')
    .single()
  if (error || !nova) return { ok: false, erro: `Não deu para criar a unidade: ${error?.message ?? 'erro desconhecido'}` }
  const id = nova.id as string

  await db.from('bonus_config').insert({ empresa_id: id, ativo: false, mostrar_para_colaborador: true, niveis: NIVEIS_PADRAO })

  if (dados.copiar) {
    const [{ data: funcoes }, { data: catalogo }] = await Promise.all([
      db.from('funcoes').select('nome, descricao, ativo').eq('empresa_id', origem.id).eq('ativo', true),
      db.from('extrafix_catalogo').select('nome, natureza, preco, comissao_pct, comissao, rapido, frase, ativo, ordem, incluso_clube').eq('empresa_id', origem.id).eq('ativo', true),
    ])
    if (funcoes?.length) await db.from('funcoes').insert(funcoes.map((f) => ({ ...f, empresa_id: id })))
    if (catalogo?.length) await db.from('extrafix_catalogo').insert(catalogo.map((c) => ({ ...c, empresa_id: id })))
  }

  revalidatePath('/tarefix/painel', 'layout')
  return { ok: true, id }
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
  return { ok: true }
}
