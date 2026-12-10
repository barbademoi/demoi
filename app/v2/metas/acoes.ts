'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { salvarMetas } from '@/app/dashboard/metas/actions'

export interface MetaBarbeiroV2 {
  id: string
  bronze: number
  prata: number
  ouro: number
  premioBronze: string
  premioPrata: string
  premioOuro: string
}

export interface DadosMetasV2 {
  mes: number
  ano: number
  modoMeta: 'faturamento' | 'comissao' | 'ambos'
  baseMeta: 'faturamento' | 'comissao'
  casa: { bronze: number; prata: number; ouro: number; premioBronze: string; premioPrata: string; premioOuro: string }
  barbeiros: MetaBarbeiroV2[]
}

const valor = (n: unknown) => {
  const v = Number(n)
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0
}
const texto = (t: unknown) => String(t ?? '').trim().slice(0, 80)

/**
 * Salva as metas pelo 2.0 com a MESMA gravação do painel de sempre
 * (salvarMetas): trava de mês fechado, base da meta, faixas da casa e de cada
 * barbeiro.
 *
 * O faturamento da casa (faturamento_acumulado) mora na mesma linha das metas
 * e é lançado no Lançar. O salvarMetas regrava esse campo, então ele é lido
 * aqui na hora de salvar e devolvido igual: salvar a meta nunca mexe no que
 * foi lançado.
 */
export async function salvarMetasV2(d: DadosMetasV2): Promise<{ ok: true; salvos: number } | { error: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Entre de novo para salvar.' }

  const mes = Math.trunc(Number(d.mes))
  const ano = Math.trunc(Number(d.ano))
  if (!(mes >= 1 && mes <= 12) || !(ano >= 2024 && ano <= 2100)) return { error: 'Mês inválido.' }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any
  const { data: usuario } = await db.from('usuarios').select('barbearia_id').eq('id', user.id).maybeSingle()
  if (!usuario?.barbearia_id) return { error: 'Barbearia não encontrada.' }
  const [{ data: atual }, { data: daCasa }] = await Promise.all([
    db.from('metas').select('faturamento_acumulado').eq('barbearia_id', usuario.barbearia_id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    db.from('barbeiros').select('id').eq('barbearia_id', usuario.barbearia_id),
  ])
  // Só barbeiros desta barbearia entram na gravação.
  const ids = new Set(((daCasa ?? []) as { id: string }[]).map((b) => b.id))

  const modo = ['faturamento', 'comissao', 'ambos'].includes(d.modoMeta) ? d.modoMeta : 'comissao'
  const base = modo === 'ambos' ? (d.baseMeta === 'faturamento' ? 'faturamento' : 'comissao') : modo

  const fd = new FormData()
  fd.set('mes', String(mes))
  fd.set('ano', String(ano))
  fd.set('modo_meta', modo)
  fd.set('base_meta', base)
  fd.set('meta_coletiva_bronze', String(valor(d.casa.bronze)))
  fd.set('meta_coletiva_prata', String(valor(d.casa.prata)))
  fd.set('meta_coletiva', String(valor(d.casa.ouro)))
  fd.set('premio_coletivo_bronze', texto(d.casa.premioBronze))
  fd.set('premio_coletivo_prata', texto(d.casa.premioPrata))
  fd.set('premio_coletivo', texto(d.casa.premioOuro))
  fd.set('faturamento_acumulado', String(Number(atual?.faturamento_acumulado) || 0))
  fd.set('barbeiros', JSON.stringify(
    (d.barbeiros ?? []).filter((b) => ids.has(String(b.id))).slice(0, 60).map((b) => ({
      id: String(b.id),
      bronze_comm: valor(b.bronze),
      prata_comm: valor(b.prata),
      ouro_comm: valor(b.ouro),
      bronze_premio: texto(b.premioBronze),
      prata_premio: texto(b.premioPrata),
      ouro_premio: texto(b.premioOuro),
    })),
  ))

  const res = await salvarMetas(fd)
  if (!res || 'error' in res) return { error: res?.error ?? 'Não deu para salvar agora.' }
  revalidatePath('/v2', 'layout')
  revalidatePath('/b2/[codigo]', 'layout')
  return { ok: true, salvos: 'salvos' in res ? Number(res.salvos) || 0 : 0 }
}

export interface MetasDoPeriodo {
  existe: boolean
  casa: DadosMetasV2['casa']
  barbeiros: MetaBarbeiroV2[]
  /** Metas mais recentes antes deste período, para o botão "Copiar". */
  anterior: { mes: number; ano: number; casa: DadosMetasV2['casa']; barbeiros: MetaBarbeiroV2[] } | null
}

type LinhaMeta = {
  id: string; mes: number; ano: number
  meta_coletiva: number | null; meta_coletiva_bronze: number | null; meta_coletiva_prata: number | null
  premio_coletivo: string | null; premio_coletivo_bronze: string | null; premio_coletivo_prata: string | null
}
type LinhaInd = {
  barbeiro_id: string; bronze_comm: number | null; prata_comm: number | null; ouro_comm: number | null
  bronze_premio: string | null; prata_premio: string | null; ouro_premio: string | null
}

function casaDe(m: LinhaMeta): DadosMetasV2['casa'] {
  return {
    bronze: Number(m.meta_coletiva_bronze) || 0,
    prata: Number(m.meta_coletiva_prata) || 0,
    ouro: Number(m.meta_coletiva) || 0,
    premioBronze: m.premio_coletivo_bronze ?? '',
    premioPrata: m.premio_coletivo_prata ?? '',
    premioOuro: m.premio_coletivo ?? '',
  }
}
function barbeirosDe(inds: LinhaInd[]): MetaBarbeiroV2[] {
  return inds.map((i) => ({
    id: i.barbeiro_id,
    bronze: Number(i.bronze_comm) || 0,
    prata: Number(i.prata_comm) || 0,
    ouro: Number(i.ouro_comm) || 0,
    premioBronze: i.bronze_premio ?? '',
    premioPrata: i.prata_premio ?? '',
    premioOuro: i.ouro_premio ?? '',
  }))
}

/** As metas de um período (e as mais recentes antes dele), para o editor. */
export async function carregarMetasV2(mes: number, ano: number): Promise<MetasDoPeriodo | { error: string }> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Entre de novo.' }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any
  const { data: usuario } = await db.from('usuarios').select('barbearia_id').eq('id', user.id).maybeSingle()
  if (!usuario?.barbearia_id) return { error: 'Barbearia não encontrada.' }

  const { data: todas } = await db
    .from('metas')
    .select('id, mes, ano, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, premio_coletivo, premio_coletivo_bronze, premio_coletivo_prata')
    .eq('barbearia_id', usuario.barbearia_id)
    .order('ano', { ascending: false })
    .order('mes', { ascending: false })
    .limit(36)
  const lista = (todas ?? []) as LinhaMeta[]
  const doPeriodo = lista.find((m) => m.mes === mes && m.ano === ano) ?? null
  const antes = lista.find((m) => m.ano < ano || (m.ano === ano && m.mes < mes)) ?? null
  const ids = [doPeriodo?.id, antes?.id].filter(Boolean) as string[]
  const { data: indsRaw } = ids.length
    ? await db.from('metas_individuais').select('meta_id, barbeiro_id, bronze_comm, prata_comm, ouro_comm, bronze_premio, prata_premio, ouro_premio').in('meta_id', ids)
    : { data: [] }
  const inds = (indsRaw ?? []) as (LinhaInd & { meta_id: string })[]
  const vazia: DadosMetasV2['casa'] = { bronze: 0, prata: 0, ouro: 0, premioBronze: '', premioPrata: '', premioOuro: '' }
  return {
    existe: !!doPeriodo,
    casa: doPeriodo ? casaDe(doPeriodo) : vazia,
    barbeiros: doPeriodo ? barbeirosDe(inds.filter((i) => i.meta_id === doPeriodo.id)) : [],
    anterior: antes
      ? { mes: antes.mes, ano: antes.ano, casa: casaDe(antes), barbeiros: barbeirosDe(inds.filter((i) => i.meta_id === antes.id)) }
      : null,
  }
}
