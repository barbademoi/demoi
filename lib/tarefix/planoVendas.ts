import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { anoMesDe, fimDoMes } from '@/lib/tarefix/datas'
import { montarPlano, valeHoje, type ConfigPlano, type ItemPlano, type PlanoTela } from '@/lib/tarefix/planoVendasRegras'

export * from '@/lib/tarefix/planoVendasRegras'

/**
 * PLANO DE VENDAS do colaborador (ex.: barbeiro com meta individual).
 *  - 'dia': serviço para oferecer nos dias escolhidos; vendeu → check do dia.
 *  - 'mes': cota do mês (ex.: 3 hidratações). Aparece todo dia com o contador
 *    e SOME quando bate a cota (volta no mês seguinte).
 * Lembrete de hora em hora, dentro da janela/dias do plano, com o próximo
 * serviço pendente (vai alternando).
 * NÃO é server action: quem chama já validou o colaborador/dono.
 */

type Db = ReturnType<typeof createTarefixAdmin>

export async function lerItens(colaboradorId: string, db: Db): Promise<ItemPlano[]> {
  const { data } = await db.from('plano_vendas_itens').select('*').eq('colaborador_id', colaboradorId)
  return (data ?? []) as ItemPlano[]
}

export async function lerConfig(colaboradorId: string, db: Db): Promise<ConfigPlano | null> {
  const { data } = await db.from('plano_vendas_config').select('*').eq('colaborador_id', colaboradorId).maybeSingle()
  return (data as ConfigPlano | null) ?? null
}

/** Vendas do mês (de `hoje`) do colaborador. */
export async function lerRegistrosMes(colaboradorId: string, hoje: string, db: Db) {
  const mes = anoMesDe(hoje)
  const { data } = await db.from('plano_vendas_registros').select('id, item_id, data, criado_em').eq('colaborador_id', colaboradorId).gte('data', `${mes}-01`).lte('data', fimDoMes(mes))
  return (data ?? []) as { id: string; item_id: string; data: string; criado_em: string }[]
}

export async function carregarPlano(colaboradorId: string, hoje: string, db: Db = createTarefixAdmin()): Promise<PlanoTela | null> {
  const [itens, cfg, regs] = await Promise.all([lerItens(colaboradorId, db), lerConfig(colaboradorId, db), lerRegistrosMes(colaboradorId, hoje, db)])
  if (!itens.length) return null
  return montarPlano(itens, regs, cfg, hoje)
}

/** Colaborador tocou "vendi". 'dia': uma vez por dia; 'mes': até bater a cota. */
export type Venda = { titulo: string; tipo: 'dia' | 'mes'; feitas: number; meta: number }

export async function registrarVenda(ctx: { colaboradorId: string; empresaId: string }, itemId: string, hoje: string, db: Db = createTarefixAdmin()): Promise<{ ok: true; venda?: Venda } | { ok: false; erro: string }> {
  const { data: item } = await db.from('plano_vendas_itens').select('*').eq('id', itemId).eq('colaborador_id', ctx.colaboradorId).maybeSingle()
  if (!item || !valeHoje(item as ItemPlano, hoje)) return { ok: false, erro: 'Este serviço não está no seu plano de hoje.' }
  const regs = (await lerRegistrosMes(ctx.colaboradorId, hoje, db)).filter((r) => r.item_id === itemId)
  if (item.tipo === 'dia' && regs.some((r) => r.data === hoje)) return { ok: true }
  // meta do mês não trava: pode vender acima da quantidade (compensa os outros serviços)
  const { error } = await db.from('plano_vendas_registros').insert({ empresa_id: ctx.empresaId, colaborador_id: ctx.colaboradorId, item_id: itemId, data: hoje })
  if (error) return { ok: false, erro: 'Não consegui registrar. Confira a internet.' }
  const doMes = regs.length + 1
  return { ok: true, venda: { titulo: item.titulo, tipo: item.tipo, feitas: item.tipo === 'mes' ? doMes : 1, meta: item.tipo === 'mes' ? Math.max(1, item.meta_mes ?? 1) : 1 } }
}

/** Texto do aviso ao dono quando o colaborador vende (null = não avisa). */
export function avisoDaVenda(nome: string, v: Venda): { titulo: string; corpo: string } {
  const primeiro = nome.split(' ')[0]
  if (v.tipo === 'mes' && v.feitas > v.meta) return { titulo: `🔥 ${primeiro} vendeu: ${v.titulo}`, corpo: `${v.feitas} no mês (a meta era ${v.meta}). Está compensando os outros serviços.` }
  if (v.tipo === 'mes' && v.feitas === v.meta) return { titulo: `🏆 ${primeiro} bateu a meta de ${v.titulo}!`, corpo: `${v.feitas} de ${v.meta} vendidas no mês.` }
  if (v.tipo === 'mes') return { titulo: `💈 ${primeiro} vendeu: ${v.titulo}`, corpo: `${v.feitas} de ${v.meta} no mês.` }
  return { titulo: `💈 ${primeiro} vendeu: ${v.titulo}`, corpo: 'Serviço do plano de hoje.' }
}

/** Desfaz a última venda registrada HOJE naquele item. */
export async function desfazerVenda(colaboradorId: string, itemId: string, hoje: string, db: Db = createTarefixAdmin()): Promise<{ ok: true } | { ok: false; erro: string }> {
  const regs = (await lerRegistrosMes(colaboradorId, hoje, db)).filter((r) => r.item_id === itemId && r.data === hoje).sort((a, b) => (b.criado_em ?? '').localeCompare(a.criado_em ?? ''))
  if (!regs.length) return { ok: true }
  const { error } = await db.from('plano_vendas_registros').delete().eq('id', regs[0].id).eq('colaborador_id', colaboradorId)
  return error ? { ok: false, erro: 'Não consegui desfazer.' } : { ok: true }
}

