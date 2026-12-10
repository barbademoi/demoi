'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { AGENDAS, baseDoHistorico, CONFIG_PADRAO, diasDeTrabalho, lerConfig, lerItens, nivelPorId, simularNivel, situacaoAtual, ultimosMeses, type Agenda, type Historico, type NivelId, type PorMes } from '@/lib/tarefix/planoVendas'
import { anoMesDe, hojeSP } from '@/lib/tarefix/datas'
import { extrafixLiberado, motivoBloqueio } from '@/lib/tarefix/extrafix'
import { camposParaPlano, clubeDaEmpresa, comCatalogo, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { MAX_PCT_BONUS } from '@/lib/tarefix/planoVendasRegras'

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
  // Todo item é meta do mês e vem do catálogo (preço, comissão e frase moram lá).
  // Item antigo, de antes do catálogo: só a meta e o ativo mudam.
  const meta = Math.round(Number(d.meta_mes))
  if (!Number.isFinite(meta) || meta < 1 || meta > 999) return { ok: false, erro: 'Quantas vendas no mês? (1 a 999)' }
  if (!doCatalogo) {
    if (!d.id) return { ok: false, erro: 'Escolha o serviço ou produto do catálogo.' }
    const { error } = await r.s.db.from('plano_vendas_itens').update({ tipo: 'mes', dias_semana: [], meta_mes: meta, ativo: d.ativo !== false }).eq('id', d.id).eq('colaborador_id', colaboradorId)
    if (error) return { ok: false, erro: 'Não consegui salvar.' }
    revalidatePath('/tarefix/painel/plano-vendas')
    revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
    return { ok: true }
  }
  const linha = {
    ...doCatalogo,
    titulo: doCatalogo.titulo.trim().slice(0, 120),
    empresa_id: r.s.empresa.id,
    colaborador_id: colaboradorId,
    catalogo_id: d.catalogo_id,
    tipo: 'mes',
    dias_semana: [],
    meta_mes: meta,
    ativo: d.ativo !== false,
  }
  const q = r.s.db.from('plano_vendas_itens')
  const { error } = d.id ? await q.update(linha).eq('id', d.id).eq('colaborador_id', colaboradorId) : await q.insert(linha)
  if (error) return { ok: false, erro: 'Não consegui salvar.' }
  // primeiro item: cria a configuração do lembrete com o padrão
  await r.s.db.from('plano_vendas_config').upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, ...CONFIG_PADRAO }, { onConflict: 'colaborador_id', ignoreDuplicates: true })
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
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
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}

export async function excluirItemPlano(colaboradorId: string, itemId: string): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const { error } = await r.s.db.from('plano_vendas_itens').delete().eq('id', itemId).eq('colaborador_id', colaboradorId)
  if (error) return { ok: false, erro: 'Não consegui excluir.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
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
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}

export type DadosRoteiro = {
  nivel: NivelId
  pct_assinantes: number | null
  agenda: Agenda | null
  /** Últimos meses, como no relatório do sistema (o Extrafix tira a média). */
  historico: Historico
  /** Itens do mês: facilidade e se ele faz. */
  itens: { id: string; facilidade: number; faz: boolean }[]
}

/** Só os meses da reunião, só números válidos (R$ até 999.999; atendimentos até 9.999). */
function limparHistorico(h: Historico | null | undefined, meses: string[], ids: Set<string>): Historico {
  const linha = (pm: unknown, max: number): PorMes => {
    const out: PorMes = {}
    for (const m of meses) {
      const v = (pm as PorMes | undefined)?.[m]
      const n = v === null || v === undefined || (v as unknown) === '' ? null : Number(v)
      out[m] = n !== null && Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null
    }
    return out
  }
  const itens: Record<string, PorMes> = {}
  for (const [id, pm] of Object.entries(h?.itens ?? {})) if (ids.has(id)) itens[id] = linha(pm, 999999)
  return { atendimentos: linha(h?.atendimentos, 9999), extras: linha(h?.extras, 999999), itens }
}

/**
 * Reunião individual (roteiro): grava os últimos meses, o que ele faz, onde
 * tem facilidade e a agenda, e aplica as metas do plano escolhido.
 */
export async function aplicarRoteiro(colaboradorId: string, d: DadosRoteiro): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const nivel = nivelPorId(d.nivel)
  if (!nivel) return { ok: false, erro: 'Escolha um plano.' }
  const clube = clubeDaEmpresa(r.s.empresa)
  const pct = clube?.ativo && d.pct_assinantes !== null && d.pct_assinantes !== undefined ? Math.round(Number(d.pct_assinantes)) : null
  if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) return { ok: false, erro: 'Quantos dos atendimentos são de assinantes?' }
  const agenda = AGENDAS.find((a) => a.id === d.agenda)?.id ?? null
  const [doBanco, cfg, { data: cat }] = await Promise.all([
    lerItens(colaboradorId, r.s.db),
    lerConfig(colaboradorId, r.s.db),
    r.s.db.from('extrafix_catalogo').select('id, incluso_clube, comissao_pct').eq('empresa_id', r.s.empresa.id),
  ])
  const hojeData = hojeSP()
  const meses = ultimosMeses(hojeData)
  const historico = limparHistorico(d.historico, meses, new Set(doBanco.map((i) => i.id)))
  const enviados = new Map((Array.isArray(d.itens) ? d.itens : []).map((x) => [x.id, x]))
  // o que ele faz e onde tem facilidade
  const mudados = doBanco.map((i) => {
    const x = enviados.get(i.id)
    if (!x || i.tipo !== 'mes') return i
    return { ...i, ativo: Boolean(x.faz), facilidade: x.facilidade === 1 ? 1 : x.facilidade === -1 ? -1 : 0 }
  })
  const ctx = { clube, pctAssinantes: pct, agenda }
  const base = baseDoHistorico(comCatalogo(mudados, (cat ?? []) as Pick<ItemCatalogo, 'id' | 'incluso_clube' | 'comissao_pct'>[]), historico, meses, ctx)
  const itens = base.itens
  if (base.atendMes < 1) return { ok: false, erro: 'Quantos atendimentos ele fez nos últimos meses?' }
  if (base.atendMes > 5000) return { ok: false, erro: 'Confira os atendimentos (é o total do mês).' }
  if (!itens.some((i) => i.ativo && i.tipo === 'mes' && (i.rapido || i.natureza === 'produto'))) return { ok: false, erro: 'Ele precisa fazer pelo menos um extra feito na hora ou vender um produto.' }
  const mes = anoMesDe(hojeData)
  const dias = diasDeTrabalho(mes, `${mes}-01`, cfg?.dias_semana ?? CONFIG_PADRAO.dias_semana).length
  const hoje = situacaoAtual(itens, base.atendMes, ctx, base.semItem)
  const sim = simularNivel(itens, base.atendMes, nivel.id, dias, hoje.conhecido ? hoje.bolso : null, ctx)
  const metas = new Map(sim.itens.map((l) => [l.id, l.meta]))
  for (const i of itens) {
    if (!enviados.has(i.id) || i.tipo !== 'mes') continue
    const media = i.base_mes === null || i.base_mes === undefined ? null : Math.min(9999, Math.round(Number(i.base_mes)))
    const { error } = await r.s.db
      .from('plano_vendas_itens')
      .update({ ativo: i.ativo, base_mes: media, facilidade: i.facilidade ?? 0, ...(metas.has(i.id) ? { meta_mes: metas.get(i.id) } : {}) })
      .eq('id', i.id)
      .eq('colaborador_id', colaboradorId)
    if (error) return { ok: false, erro: 'Não consegui aplicar as metas.' }
  }
  const { error } = await r.s.db.from('plano_vendas_config').upsert(
    {
      ...(cfg ?? { ...CONFIG_PADRAO }),
      colaborador_id: colaboradorId,
      empresa_id: r.s.empresa.id,
      nivel: nivel.id,
      clientes_mes: base.atendMes,
      base_extras_mes: hoje.conhecido ? hoje.bolso : (cfg?.base_extras_mes ?? null),
      atend_dia: null,
      historico,
      pct_assinantes: pct,
      agenda,
    },
    { onConflict: 'colaborador_id' },
  )
  if (error) return { ok: false, erro: 'Não consegui salvar o plano.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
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
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}

function revalidarVendas() {
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/tarefix/painel/vendas')
  revalidatePath('/tarefix/painel/vendas/mes')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
}

/**
 * Tira o colaborador das vendas (ex.: plano montado nele por engano).
 * - Nunca vendeu nada: apaga o plano e o lembrete, como se não tivesse existido.
 * - Já tem venda: pausa todos os itens e desliga os lembretes. Apagar o item
 *   apagaria as vendas junto (e a comissão do mês), então o histórico fica.
 * Nos dois casos ele some do Hoje e para de receber lembrete de venda.
 */
export async function tirarDasVendas(colaboradorId: string): Promise<Resultado & { apagado?: boolean }> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const empresaId = r.s.empresa.id
  const { count, error: erroConta } = await r.s.db.from('plano_vendas_registros').select('id', { count: 'exact', head: true }).eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
  if (erroConta) return { ok: false, erro: 'Não consegui tirar das vendas. Tente de novo.' }
  if ((count ?? 0) === 0) {
    const { error } = await r.s.db.from('plano_vendas_itens').delete().eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
    if (error) return { ok: false, erro: 'Não consegui tirar das vendas. Tente de novo.' }
    await r.s.db.from('plano_vendas_config').delete().eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
    revalidarVendas()
    return { ok: true, apagado: true }
  }
  const { error } = await r.s.db.from('plano_vendas_itens').update({ ativo: false }).eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
  if (error) return { ok: false, erro: 'Não consegui tirar das vendas. Tente de novo.' }
  await r.s.db.from('plano_vendas_config').update({ lembrete_ativo: false, lembrete_marketing: false }).eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
  revalidarVendas()
  return { ok: true, apagado: false }
}

/** Desfaz o "tirar das vendas" de quem já tinha vendido: reativa os itens e os lembretes. */
export async function voltarParaVendas(colaboradorId: string): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const empresaId = r.s.empresa.id
  const { error } = await r.s.db.from('plano_vendas_itens').update({ ativo: true }).eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
  if (error) return { ok: false, erro: 'Não consegui colocar de volta. Tente de novo.' }
  await r.s.db.from('plano_vendas_config').update({ lembrete_ativo: true, lembrete_marketing: true }).eq('colaborador_id', colaboradorId).eq('empresa_id', empresaId)
  revalidarVendas()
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
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}

/**
 * Bônus da meta do plano (vale para toda a equipe): níveis em % da meta do
 * mês (ex.: 80%, 100%, 120%) com o prêmio de cada um. Prêmio em R$ entra
 * somado no fechamento das comissões.
 */
export async function salvarBonusVendas(d: { ativo: boolean; niveis: { percentual: number; premio: string }[] }): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false, erro: motivoBloqueio(s.empresa) }
  const niveis = (Array.isArray(d.niveis) ? d.niveis : [])
    .map((n) => ({ percentual: Math.round(Number(n.percentual)), premio: String(n.premio ?? '').trim().slice(0, 40) }))
    .filter((n) => n.premio || n.percentual)
  if (d.ativo) {
    if (!niveis.length) return { ok: false, erro: 'Cadastre pelo menos um nível.' }
    if (niveis.some((n) => !Number.isFinite(n.percentual) || n.percentual < 1 || n.percentual > MAX_PCT_BONUS)) return { ok: false, erro: `Cada nível precisa de um % da meta entre 1 e ${MAX_PCT_BONUS}.` }
    if (niveis.some((n) => !n.premio)) return { ok: false, erro: 'Cada nível precisa de um prêmio (ex.: R$ 50).' }
    if (new Set(niveis.map((n) => n.percentual)).size !== niveis.length) return { ok: false, erro: 'Dois níveis com o mesmo %.' }
  }
  niveis.sort((a, b) => a.percentual - b.percentual)
  const { error } = await s.db.from('empresas').update({ extrafix_bonus_ativo: Boolean(d.ativo), extrafix_bonus_niveis: niveis.filter((n) => n.premio && n.percentual >= 1) }).eq('id', s.empresa.id)
  if (error) return { ok: false, erro: 'Não consegui salvar o bônus.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  revalidatePath('/tarefix/painel/vendas/mes')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}
