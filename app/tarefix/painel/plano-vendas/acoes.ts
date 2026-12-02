'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { CONFIG_PADRAO, diasDeTrabalho, lerConfig, lerItens, nivelPorId, simularNivel, type NivelId } from '@/lib/tarefix/planoVendas'
import { anoMesDe, hojeSP } from '@/lib/tarefix/datas'
import { extrafixLiberado, motivoBloqueio } from '@/lib/tarefix/extrafix'
import { camposParaPlano, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const diasValidos = (d: unknown) => (Array.isArray(d) ? Array.from(new Set(d.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))).sort() : [])

async function colabDaEmpresa(colaboradorId: string) {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false as const, erro: motivoBloqueio(s.empresa) }
  const { data: c } = await s.db.from('colaboradores').select('id, empresa_id, eh_dono').eq('id', colaboradorId).maybeSingle()
  if (!c || c.empresa_id !== s.empresa.id || c.eh_dono) return { ok: false as const, erro: 'Colaborador não encontrado.' }
  return { s, c }
}

export type DadosItem = { id?: string; catalogo_id?: string | null; titulo: string; dica: string; tipo: 'dia' | 'mes'; dias_semana: number[]; meta_mes: number | null; ativo: boolean; comissao: number | null; rapido: boolean }

export async function salvarItemPlano(colaboradorId: string, d: DadosItem): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  // item do catálogo: nome, preço, comissão, rápido e frase vêm de lá
  let doCatalogo: ReturnType<typeof camposParaPlano> | null = null
  if (d.catalogo_id) {
    const { data: c } = await r.s.db.from('extrafix_catalogo').select('*').eq('id', d.catalogo_id).eq('empresa_id', r.s.empresa.id).maybeSingle()
    if (!c) return { ok: false, erro: 'Esse item não está mais no catálogo.' }
    doCatalogo = camposParaPlano(c as ItemCatalogo)
  }
  const titulo = (doCatalogo?.titulo ?? d.titulo).trim().slice(0, 120)
  if (titulo.length < 2) return { ok: false, erro: 'Escolha o serviço ou produto do catálogo.' }
  const tipo = d.tipo === 'mes' ? 'mes' : 'dia'
  const meta = tipo === 'mes' ? Math.round(Number(d.meta_mes)) : null
  if (tipo === 'mes' && (!Number.isFinite(meta) || (meta as number) < 1 || (meta as number) > 999)) return { ok: false, erro: 'Quantas vendas no mês? (1 a 999)' }
  const linha = {
    empresa_id: r.s.empresa.id,
    colaborador_id: colaboradorId,
    titulo,
    dica: d.dica.trim().slice(0, 240) || null,
    tipo,
    dias_semana: tipo === 'dia' ? diasValidos(d.dias_semana) : [],
    meta_mes: meta,
    ativo: d.ativo !== false,
    comissao: d.comissao !== null && Number.isFinite(Number(d.comissao)) && Number(d.comissao) > 0 ? Math.min(9999, Math.round(Number(d.comissao) * 100) / 100) : null,
    rapido: Boolean(d.rapido),
    ...(doCatalogo ? { ...doCatalogo, titulo, dica: doCatalogo.dica, catalogo_id: d.catalogo_id } : {}),
  }
  const q = r.s.db.from('plano_vendas_itens')
  const { error } = d.id ? await q.update(linha).eq('id', d.id).eq('colaborador_id', colaboradorId) : await q.insert(linha)
  if (error) return { ok: false, erro: 'Não consegui salvar.' }
  // primeiro item: cria a configuração do lembrete com o padrão
  await r.s.db.from('plano_vendas_config').upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, ...CONFIG_PADRAO }, { onConflict: 'colaborador_id', ignoreDuplicates: true })
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

/** Plano novo: coloca todos os itens ativos do catálogo (meta do mês 1; depois o nível acerta). */
export async function montarPlanoDoCatalogo(colaboradorId: string): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const [{ data: cat }, itens] = await Promise.all([
    r.s.db.from('extrafix_catalogo').select('*').eq('empresa_id', r.s.empresa.id).eq('ativo', true).order('ordem').order('nome'),
    lerItens(colaboradorId, r.s.db),
  ])
  const ja = new Set(itens.map((i) => i.catalogo_id).filter(Boolean))
  const novos = ((cat ?? []) as ItemCatalogo[]).filter((c) => !ja.has(c.id))
  if (!novos.length) return { ok: false, erro: 'Cadastre os serviços e produtos no Catálogo primeiro.' }
  const { error } = await r.s.db.from('plano_vendas_itens').insert(
    novos.map((c, k) => ({ ...camposParaPlano(c), empresa_id: r.s.empresa.id, colaborador_id: colaboradorId, catalogo_id: c.id, tipo: 'mes', dias_semana: [], meta_mes: 1, ativo: true, ordem: itens.length + k })),
  )
  if (error) return { ok: false, erro: 'Não consegui montar o plano.' }
  await r.s.db.from('plano_vendas_config').upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, ...CONFIG_PADRAO }, { onConflict: 'colaborador_id', ignoreDuplicates: true })
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

export async function excluirItemPlano(colaboradorId: string, itemId: string): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const { error } = await r.s.db.from('plano_vendas_itens').delete().eq('id', itemId).eq('colaborador_id', colaboradorId)
  if (error) return { ok: false, erro: 'Não consegui excluir.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

export async function salvarLembretePlano(colaboradorId: string, d: { lembrete_ativo: boolean; hora_inicio: string; hora_fim: string; dias_semana: number[]; lembrete_marketing: boolean }): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  if (!HORA.test(d.hora_inicio) || !HORA.test(d.hora_fim)) return { ok: false, erro: 'Escolha o horário de início e fim.' }
  if (d.hora_fim <= d.hora_inicio) return { ok: false, erro: 'O fim precisa ser depois do início.' }
  const { error } = await r.s.db
    .from('plano_vendas_config')
    .upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, lembrete_ativo: Boolean(d.lembrete_ativo), hora_inicio: d.hora_inicio, hora_fim: d.hora_fim, dias_semana: diasValidos(d.dias_semana), lembrete_marketing: d.lembrete_marketing !== false }, { onConflict: 'colaborador_id' })
  if (error) return { ok: false, erro: 'Não consegui salvar o lembrete.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

/**
 * Reunião individual: escolhe o nível com o colaborador. Grava a base
 * (clientes/mês e média atual de extras) e recalcula as metas do mês.
 */
export async function aplicarNivelPlano(colaboradorId: string, d: { nivel: NivelId; clientes_mes: number; base_extras_mes: number | null }): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const nivel = nivelPorId(d.nivel)
  const clientes = Math.round(Number(d.clientes_mes))
  if (!nivel) return { ok: false, erro: 'Escolha um nível.' }
  if (!Number.isFinite(clientes) || clientes < 1 || clientes > 5000) return { ok: false, erro: 'Quantos clientes ele atende por mês?' }
  const base = d.base_extras_mes !== null && Number.isFinite(Number(d.base_extras_mes)) && Number(d.base_extras_mes) >= 0 ? Math.round(Number(d.base_extras_mes) * 100) / 100 : null
  const [itens, cfg] = await Promise.all([lerItens(colaboradorId, r.s.db), lerConfig(colaboradorId, r.s.db)])
  if (!itens.some((i) => i.ativo && i.tipo === 'mes' && (i.rapido || i.natureza === 'produto'))) return { ok: false, erro: 'O plano precisa de pelo menos um serviço feito na hora ou um produto.' }
  const mes = anoMesDe(hojeSP())
  const dias = diasDeTrabalho(mes, `${mes}-01`, cfg?.dias_semana ?? CONFIG_PADRAO.dias_semana).length
  const sim = simularNivel(itens, clientes, nivel.id, dias, base)
  for (const l of sim.itens) {
    const { error } = await r.s.db.from('plano_vendas_itens').update({ meta_mes: l.meta }).eq('id', l.id).eq('colaborador_id', colaboradorId)
    if (error) return { ok: false, erro: 'Não consegui aplicar as metas.' }
  }
  const { error } = await r.s.db
    .from('plano_vendas_config')
    .upsert({ ...(cfg ?? { ...CONFIG_PADRAO }), colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, nivel: nivel.id, clientes_mes: clientes, base_extras_mes: base }, { onConflict: 'colaborador_id' })
  if (error) return { ok: false, erro: 'Não consegui salvar o nível.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

/** Ajuste manual das quantidades (o plano passa a ser "personalizado"). */
export async function salvarMetasPlano(colaboradorId: string, metas: { id: string; meta: number }[]): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  for (const m of metas) {
    const meta = Math.round(Number(m.meta))
    if (!Number.isFinite(meta) || meta < 1 || meta > 999) return { ok: false, erro: 'Cada meta precisa ser de 1 a 999 (para tirar um serviço, pause ou exclua).' }
  }
  for (const m of metas) {
    const { error } = await r.s.db.from('plano_vendas_itens').update({ meta_mes: Math.round(m.meta) }).eq('id', m.id).eq('colaborador_id', colaboradorId).eq('tipo', 'mes')
    if (error) return { ok: false, erro: 'Não consegui salvar as metas.' }
  }
  await r.s.db.from('plano_vendas_config').update({ nivel: null }).eq('colaborador_id', colaboradorId)
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

/** Liga/desliga o bônus das tarefas do mês para este colaborador. */
export async function salvarSemBonus(colaboradorId: string, semBonus: boolean): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const { error } = await r.s.db.from('colaboradores').update({ sem_bonus: Boolean(semBonus) }).eq('id', colaboradorId).eq('eh_dono', false)
  if (error) return { ok: false, erro: 'Não consegui salvar.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/tarefix/painel/mes')
  return { ok: true }
}
