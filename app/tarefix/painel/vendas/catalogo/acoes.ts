'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { extrafixLiberado, motivoBloqueio } from '@/lib/tarefix/extrafix'
import { camposParaPlano, validarCatalogo, type DadosCatalogo } from '@/lib/tarefix/catalogoRegras'

async function donoComExtrafix() {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false as const, erro: motivoBloqueio(s.empresa) }
  return s
}

function revalidar() {
  revalidatePath('/tarefix/painel/vendas/catalogo')
  revalidatePath('/tarefix/painel/plano-vendas')
}

/**
 * Cria ou altera um serviço/produto do catálogo. Ao alterar, os planos dos
 * barbeiros que têm esse item recebem o novo nome, preço, comissão e frase;
 * pausar no catálogo pausa nos planos (e reativar reativa).
 */
export async function salvarItemCatalogo(d: DadosCatalogo): Promise<Resultado> {
  const s = await donoComExtrafix()
  if ('ok' in s) return s
  const v = validarCatalogo(d)
  if (!v.ok) return v
  const tabela = () => s.db.from('extrafix_catalogo')
  if (d.id) {
    const { data: antes } = await tabela().select('id, ativo').eq('id', d.id).eq('empresa_id', s.empresa.id).maybeSingle()
    if (!antes) return { ok: false, erro: 'Item não encontrado.' }
    const { error } = await tabela().update(v.linha).eq('id', d.id).eq('empresa_id', s.empresa.id)
    if (error) {
      console.error('[extrafix catálogo] alterar', error)
      return { ok: false, erro: 'Não consegui salvar.' }
    }
    const mudouAtivo = antes.ativo !== v.linha.ativo
    const { error: e2 } = await s.db
      .from('plano_vendas_itens')
      .update({ ...camposParaPlano(v.linha), ...(mudouAtivo ? { ativo: v.linha.ativo } : {}) })
      .eq('empresa_id', s.empresa.id)
      .eq('catalogo_id', d.id)
    if (e2) return { ok: false, erro: 'Salvei no catálogo, mas não consegui atualizar os planos. Tente de novo.' }
  } else {
    const { count } = await tabela().select('*', { count: 'exact', head: true }).eq('empresa_id', s.empresa.id)
    if ((count ?? 0) >= 60) return { ok: false, erro: 'O catálogo chegou ao limite de 60 itens.' }
    const { error } = await tabela().insert({ ...v.linha, empresa_id: s.empresa.id, ordem: count ?? 0 })
    if (error) {
      console.error('[extrafix catálogo] cadastrar', error)
      return { ok: false, erro: 'Não consegui salvar.' }
    }
  }
  revalidar()
  return { ok: true }
}

/** Exclui do catálogo; se estiver no plano de alguém, pede para pausar em vez disso. */
export async function excluirItemCatalogo(id: string): Promise<Resultado> {
  const s = await donoComExtrafix()
  if ('ok' in s) return s
  const { count } = await s.db.from('plano_vendas_itens').select('*', { count: 'exact', head: true }).eq('empresa_id', s.empresa.id).eq('catalogo_id', id)
  if ((count ?? 0) > 0) return { ok: false, erro: `Está no plano de ${count} barbeiro${count === 1 ? '' : 's'}. Pause em vez de excluir (as vendas registradas ficam guardadas).` }
  const { error } = await s.db.from('extrafix_catalogo').delete().eq('id', id).eq('empresa_id', s.empresa.id)
  if (error) return { ok: false, erro: 'Não consegui excluir.' }
  revalidar()
  return { ok: true }
}

/**
 * Clube de assinatura da barbearia (vale para todos os barbeiros): se tem,
 * quanto de desconto o assinante tem nos extras e quais já vêm inclusos.
 */
export async function salvarClube(d: { clube: boolean; descontoPct: number; inclusos: string[]; descontoProdutosPct?: number | null }): Promise<Resultado> {
  const s = await donoComExtrafix()
  if ('ok' in s) return s
  const clube = Boolean(d.clube)
  const desconto = clube ? Number(d.descontoPct) : 0
  if (!Number.isFinite(desconto) || desconto < 0 || desconto > 100) return { ok: false, erro: 'O desconto vai de 0 a 100%.' }
  // produtos: null = sem desconto em produto (o dono não ligou)
  const prod = clube && d.descontoProdutosPct !== null && d.descontoProdutosPct !== undefined ? Number(d.descontoProdutosPct) : null
  if (prod !== null && (!Number.isFinite(prod) || prod < 0 || prod > 100)) return { ok: false, erro: 'O desconto nos produtos vai de 0 a 100%.' }
  const { error } = await s.db
    .from('empresas')
    .update({ clube, clube_desconto_pct: Math.round(desconto * 100) / 100, clube_desconto_produtos_pct: prod === null ? null : Math.round(prod * 100) / 100 })
    .eq('id', s.empresa.id)
  if (error) return { ok: false, erro: 'Não consegui salvar o clube.' }
  const inclusos = clube && Array.isArray(d.inclusos) ? d.inclusos.filter((x) => typeof x === 'string').slice(0, 200) : []
  const cat = () => s.db.from('extrafix_catalogo')
  const { error: e1 } = await cat().update({ incluso_clube: false }).eq('empresa_id', s.empresa.id).eq('incluso_clube', true)
  if (e1) return { ok: false, erro: 'Não consegui salvar os inclusos.' }
  if (inclusos.length) {
    const { error: e2 } = await cat().update({ incluso_clube: true }).eq('empresa_id', s.empresa.id).eq('natureza', 'servico').in('id', inclusos)
    if (e2) return { ok: false, erro: 'Não consegui salvar os inclusos.' }
  }
  revalidar()
  return { ok: true }
}
