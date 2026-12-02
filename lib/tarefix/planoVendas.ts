import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { anoMesDe, fimDoMes } from '@/lib/tarefix/datas'
import { montarPlano, PARTE_DO_BARBEIRO, precoDe, valeHoje, valorDe, type ConfigPlano, type ItemPlano, type PlanoTela } from '@/lib/tarefix/planoVendasRegras'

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
export type Venda = { titulo: string; tipo: 'dia' | 'mes'; feitas: number; meta: number; valor?: number; preco?: number | null; registroId?: string }

export async function registrarVenda(ctx: { colaboradorId: string; empresaId: string }, itemId: string, hoje: string, db: Db = createTarefixAdmin()): Promise<{ ok: true; venda?: Venda } | { ok: false; erro: string }> {
  const { data: item } = await db.from('plano_vendas_itens').select('*').eq('id', itemId).eq('colaborador_id', ctx.colaboradorId).maybeSingle()
  if (!item || !valeHoje(item as ItemPlano, hoje)) return { ok: false, erro: 'Este serviço não está no seu plano de hoje.' }
  const regs = (await lerRegistrosMes(ctx.colaboradorId, hoje, db)).filter((r) => r.item_id === itemId)
  if (item.tipo === 'dia' && regs.some((r) => r.data === hoje)) return { ok: true }
  // meta do mês não trava: pode vender acima da quantidade (compensa os outros serviços)
  const { data: novo, error } = await db.from('plano_vendas_registros').insert({ empresa_id: ctx.empresaId, colaborador_id: ctx.colaboradorId, item_id: itemId, data: hoje }).select('id').single()
  if (error) return { ok: false, erro: 'Não consegui registrar. Confira a internet.' }
  const doMes = regs.length + 1
  return { ok: true, venda: { titulo: item.titulo, tipo: item.tipo, feitas: item.tipo === 'mes' ? doMes : 1, meta: item.tipo === 'mes' ? Math.max(1, item.meta_mes ?? 1) : 1, valor: valorDe(item as ItemPlano), preco: precoDe(item as ItemPlano), registroId: (novo as { id?: string } | null)?.id } }
}

/** Texto do aviso ao dono quando o colaborador vende (serviço sem valor em R$). */
export function avisoDaVenda(nome: string, v: Venda): { titulo: string; corpo: string } {
  const primeiro = nome.split(' ')[0]
  if (v.tipo === 'mes' && v.feitas > v.meta) return { titulo: `🔥 ${primeiro} vendeu: ${v.titulo}`, corpo: `${v.feitas} no mês (a meta era ${v.meta}). Está compensando os outros serviços.` }
  if (v.tipo === 'mes' && v.feitas === v.meta) return { titulo: `🏆 ${primeiro} bateu a meta de ${v.titulo}!`, corpo: `${v.feitas} de ${v.meta} vendidas no mês.` }
  if (v.tipo === 'mes') return { titulo: `💈 ${primeiro} vendeu: ${v.titulo}`, corpo: `${v.feitas} de ${v.meta} no mês.` }
  return { titulo: `💈 ${primeiro} vendeu: ${v.titulo}`, corpo: 'Serviço do plano de hoje.' }
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (v: number) => (Math.round(v * 100) / 100).toFixed(2)

export type AvisoVenda = { titulo: string; corpo: string; imagem?: string }

/**
 * Avisos de uma venda no estilo das plataformas de venda: só o serviço e o valor.
 *   💰 Venda aprovada!
 *   Depilação Nasal · R$ 14,20   ← dono: valor CHEIO (entra no faturamento da barbearia)
 *   Depilação Nasal · R$ 7,10    ← barbeiro: a comissão dele
 * O valor cheio é o preço do catálogo; item antigo, sem preço: comissão ÷ 50%.
 * Serviço sem valor em R$: volta para o aviso por quantidade.
 */
export function avisosDaVenda(nome: string, v: Venda): { dono: AvisoVenda; colaborador: AvisoVenda | null } {
  const comissao = v.valor ?? 0
  if (!(comissao > 0)) return { dono: avisoDaVenda(nome, v), colaborador: null }
  const cheio = v.preco && v.preco > 0 ? v.preco : Math.round((comissao / PARTE_DO_BARBEIRO) * 100) / 100
  const titulo = '💰 Venda aprovada!'
  const img = (q: string, valor: number) => `/tarefix/api/push/valor?q=${q}&v=${num(valor)}&s=${encodeURIComponent(v.titulo.slice(0, 40))}&d=3`
  return {
    dono: { titulo, corpo: `${v.titulo} · ${reais(cheio)}`, imagem: img('dono', cheio) },
    colaborador: { titulo, corpo: `${v.titulo} · ${reais(comissao)}`, imagem: img('colab', comissao) },
  }
}

/** Desfaz a última venda registrada HOJE naquele item (devolve qual foi, para avisar o dono). */
export async function desfazerVenda(
  colaboradorId: string,
  itemId: string,
  hoje: string,
  db: Db = createTarefixAdmin()
): Promise<{ ok: true; desfeita?: { registroId: string; titulo: string; valor: number; preco: number | null } } | { ok: false; erro: string }> {
  const regs = (await lerRegistrosMes(colaboradorId, hoje, db)).filter((r) => r.item_id === itemId && r.data === hoje).sort((a, b) => (b.criado_em ?? '').localeCompare(a.criado_em ?? ''))
  if (!regs.length) return { ok: true }
  const { data: item } = await db.from('plano_vendas_itens').select('*').eq('id', itemId).maybeSingle()
  const { error } = await db.from('plano_vendas_registros').delete().eq('id', regs[0].id).eq('colaborador_id', colaboradorId)
  if (error) return { ok: false, erro: 'Não consegui desfazer.' }
  return { ok: true, desfeita: item ? { registroId: regs[0].id, titulo: item.titulo, valor: valorDe(item as ItemPlano), preco: precoDe(item as ItemPlano) } : undefined }
}

/** Aviso ao dono quando o barbeiro desfaz uma venda (o "Venda aprovada!" já tinha saído). */
export function avisoDeVendaDesfeita(nome: string, d: { titulo: string; valor: number; preco: number | null }): { titulo: string; corpo: string } {
  const cheio = d.preco && d.preco > 0 ? d.preco : d.valor > 0 ? Math.round((d.valor / PARTE_DO_BARBEIRO) * 100) / 100 : 0
  const primeiro = nome.split(' ')[0]
  return { titulo: '↩️ Venda desfeita', corpo: cheio > 0 ? `${d.titulo} · ${reais(cheio)} (${primeiro})` : `${d.titulo} (${primeiro})` }
}

