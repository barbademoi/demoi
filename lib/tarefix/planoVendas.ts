import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { anoMesDe, fimDoMes } from '@/lib/tarefix/datas'
import { bonusDaEmpresa, cheioDoRegistro, comissaoDoRegistro, descontoDoAssinante, montarPlano, PARTE_DO_BARBEIRO, precoDe, valeHoje, valorDaVenda, valorDe, type BonusVendas, type CatalogoValor, type Clube, type ConfigPlano, type ContextoVenda, type ItemPlano, type PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { clubeDaEmpresa } from '@/lib/tarefix/catalogoRegras'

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

export type RegistroGravado = { id: string; item_id: string; data: string; criado_em: string; preco: number | string | null; comissao: number | string | null; assinante: boolean; desconto_pct: number | string | null; pelo_dono: boolean; pelo_sistema?: boolean }
export const CAMPOS_REGISTRO = 'id, item_id, data, criado_em, preco, comissao, assinante, desconto_pct, pelo_dono, pelo_sistema'

/** Vendas do mês (de `hoje`) do colaborador. */
export async function lerRegistrosMes(colaboradorId: string, hoje: string, db: Db) {
  const mes = anoMesDe(hoje)
  const { data } = await db.from('plano_vendas_registros').select(CAMPOS_REGISTRO).eq('colaborador_id', colaboradorId).gte('data', `${mes}-01`).lte('data', fimDoMes(mes))
  return (data ?? []) as RegistroGravado[]
}

/** Clube da barbearia e o preço/comissão do catálogo de cada item (para o valor exato da venda). */
export async function contextoVenda(empresaId: string, itens: Pick<ItemPlano, 'catalogo_id'>[], db: Db): Promise<{ clube: Clube | null; catalogo: Map<string, CatalogoValor>; bonus: BonusVendas | null }> {
  const ids = Array.from(new Set(itens.map((i) => i.catalogo_id).filter((x): x is string => Boolean(x))))
  const [{ data: emp }, { data: cat }] = await Promise.all([
    db.from('empresas').select('clube, clube_desconto_pct, clube_desconto_produtos_pct, extrafix_bonus_ativo, extrafix_bonus_niveis').eq('id', empresaId).maybeSingle(),
    ids.length ? db.from('extrafix_catalogo').select('id, preco, comissao_pct, comissao, incluso_clube').in('id', ids) : Promise.resolve({ data: [] as (CatalogoValor & { id: string })[] }),
  ])
  return { clube: emp ? clubeDaEmpresa(emp) : null, catalogo: new Map(((cat ?? []) as (CatalogoValor & { id: string })[]).map((c) => [c.id, c])), bonus: bonusDaEmpresa(emp) }
}

/** O item com o que só o catálogo sabe (incluso no clube, comissão em %). */
function comDadosDoCatalogo<T extends ItemPlano>(i: T, ctx: ContextoVenda): T {
  const c = i.catalogo_id ? ctx.catalogo?.get(i.catalogo_id) : undefined
  if (!c) return i
  return { ...i, incluso_clube: Boolean(c.incluso_clube), comissao_por_pct: c.comissao_pct !== null && c.comissao_pct !== undefined && c.comissao_pct !== '' }
}

export async function carregarPlano(colaboradorId: string, hoje: string, db: Db = createTarefixAdmin(), empresaId?: string): Promise<PlanoTela | null> {
  const [itens, cfg, regs] = await Promise.all([lerItens(colaboradorId, db), lerConfig(colaboradorId, db), lerRegistrosMes(colaboradorId, hoje, db)])
  if (!itens.length) return null
  // com a empresa: botão do assinante e valores exatos do catálogo (o lembrete não precisa)
  const ctx: ContextoVenda = empresaId ? await contextoVenda(empresaId, itens, db) : {}
  return montarPlano(itens.map((i) => comDadosDoCatalogo(i, ctx)), regs, cfg, hoje, ctx)
}

/** Turbo de Vendas (BarberMeta 2.0): a venda vira ponto na campanha. Nunca derruba a venda. */
async function pontosDaVenda(empresaId: string, colaboradorId: string, data: string) {
  try {
    const { depoisDeMudarVenda } = await import('@/lib/bm2/turboServidor')
    await depoisDeMudarVenda(empresaId, colaboradorId, data)
  } catch (e) {
    console.error('[turbo] pontos da venda:', e)
  }
}

/** Colaborador tocou "vendi". 'dia': uma vez por dia; 'mes': até bater a cota. */
export type Venda = { titulo: string; tipo: 'dia' | 'mes'; feitas: number; meta: number; valor?: number; preco?: number | null; registroId?: string; assinante?: boolean; desconto?: number }

/**
 * Colaborador tocou "+1 vendi" (ou "+1 assinante"). Grava o valor exato da
 * venda: o preço que o cliente pagou (com o desconto do clube, se assinante)
 * e a comissão do barbeiro, tirados do catálogo NESTE momento.
 * `data` = dia da venda (hoje; ou um dia anterior quando marcada depois).
 */
export async function registrarVenda(
  ctx: { colaboradorId: string; empresaId: string },
  itemId: string,
  hoje: string,
  db: Db = createTarefixAdmin(),
  opcoes: { assinante?: boolean; data?: string; peloDono?: boolean } = {},
): Promise<{ ok: true; venda?: Venda } | { ok: false; erro: string }> {
  const { data: item } = await db.from('plano_vendas_itens').select('*').eq('id', itemId).eq('colaborador_id', ctx.colaboradorId).maybeSingle()
  const data = opcoes.data ?? hoje
  if (!item || !(data === hoje ? valeHoje(item as ItemPlano, hoje) : (item as ItemPlano).ativo || opcoes.peloDono)) return { ok: false, erro: 'Este serviço não está no seu plano de hoje.' }
  const regs = (await lerRegistrosMes(ctx.colaboradorId, data, db)).filter((r) => r.item_id === itemId)
  if (item.tipo === 'dia' && regs.some((r) => r.data === data)) return { ok: true }
  const vc = await contextoVenda(ctx.empresaId, [item as ItemPlano], db)
  const it = comDadosDoCatalogo(item as ItemPlano, vc)
  const cat = it.catalogo_id ? vc.catalogo.get(it.catalogo_id) ?? null : null
  const desconto = opcoes.assinante ? descontoDoAssinante(it, vc.clube) : 0
  const v = valorDaVenda(it, cat, desconto)
  // meta do mês não trava: pode vender acima da quantidade (compensa os outros serviços)
  const { data: novo, error } = await db
    .from('plano_vendas_registros')
    .insert({ empresa_id: ctx.empresaId, colaborador_id: ctx.colaboradorId, item_id: itemId, data, preco: v.preco, comissao: v.comissao, assinante: desconto > 0, desconto_pct: desconto, pelo_dono: Boolean(opcoes.peloDono) })
    .select('id')
    .single()
  if (error) return { ok: false, erro: 'Não consegui registrar. Confira a internet.' }
  await pontosDaVenda(ctx.empresaId, ctx.colaboradorId, data)
  const doMes = regs.length + 1
  return {
    ok: true,
    venda: { titulo: item.titulo, tipo: item.tipo, feitas: item.tipo === 'mes' ? doMes : 1, meta: item.tipo === 'mes' ? Math.max(1, item.meta_mes ?? 1) : 1, valor: v.comissao, preco: v.preco, registroId: (novo as { id?: string } | null)?.id, assinante: desconto > 0, desconto },
  }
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
  const ass = v.assinante ? ' · assinante' : ''
  return {
    dono: { titulo, corpo: `${v.titulo} · ${reais(cheio)}${ass}`, imagem: img('dono', cheio) },
    colaborador: { titulo, corpo: `${v.titulo} · ${reais(comissao)}${ass}`, imagem: img('colab', comissao) },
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
  const r = regs[0]
  if (item) await pontosDaVenda((item as ItemPlano).empresa_id, colaboradorId, hoje)
  return { ok: true, desfeita: item ? { registroId: r.id, titulo: item.titulo, valor: comissaoDoRegistro(r, item as ItemPlano), preco: cheioDoRegistro(r, item as ItemPlano) || null } : undefined }
}

/** Venda apagada pelo dono (correção): devolve o que era, para avisar o barbeiro. */
export async function excluirRegistro(
  registroId: string,
  empresaId: string,
  db: Db = createTarefixAdmin(),
): Promise<{ ok: true; removida: { colaboradorId: string; titulo: string; data: string; preco: number; comissao: number } } | { ok: false; erro: string }> {
  const { data: r } = await db.from('plano_vendas_registros').select(`colaborador_id, ${CAMPOS_REGISTRO}`).eq('id', registroId).eq('empresa_id', empresaId).maybeSingle()
  if (!r) return { ok: false, erro: 'Venda não encontrada (talvez já tenha sido tirada).' }
  const reg = r as RegistroGravado & { colaborador_id: string }
  const { data: item } = await db.from('plano_vendas_itens').select('*').eq('id', reg.item_id).maybeSingle()
  const { error } = await db.from('plano_vendas_registros').delete().eq('id', registroId).eq('empresa_id', empresaId)
  if (error) return { ok: false, erro: 'Não consegui tirar a venda.' }
  await pontosDaVenda(empresaId, reg.colaborador_id, reg.data)
  const i = (item ?? null) as ItemPlano | null
  return { ok: true, removida: { colaboradorId: reg.colaborador_id, titulo: i?.titulo ?? 'Serviço', data: reg.data, preco: cheioDoRegistro(reg, i), comissao: comissaoDoRegistro(reg, i) } }
}

/** Avisos das correções: o dono lançou/tirou uma venda (vai para o barbeiro); o barbeiro marcou uma venda esquecida (vai para o dono). */
export function avisoDeCorrecao(tipo: 'lancou' | 'tirou' | 'esquecida', d: { titulo: string; data: string; comissao: number; preco?: number | null; nome?: string; assinante?: boolean }): { titulo: string; corpo: string } {
  const dia = `${d.data.slice(8, 10)}/${d.data.slice(5, 7)}`
  const ass = d.assinante ? ' · assinante' : ''
  if (tipo === 'lancou') return { titulo: '✏️ O dono lançou uma venda sua', corpo: `${d.titulo}${ass} (${dia})${d.comissao > 0 ? ` · ${reais(d.comissao)} no seu bolso` : ''}` }
  if (tipo === 'tirou') return { titulo: '✏️ O dono tirou uma venda sua', corpo: `${d.titulo} (${dia})${d.comissao > 0 ? ` · −${reais(d.comissao)}` : ''}. Dúvida? Fale com ele.` }
  const primeiro = (d.nome ?? '').split(' ')[0]
  return { titulo: '📝 Venda marcada depois', corpo: `${d.titulo}${ass}${d.preco && d.preco > 0 ? ` · ${reais(d.preco)}` : ''} (${primeiro}, venda de ${dia})` }
}

/** Aviso ao dono quando o barbeiro desfaz uma venda (o "Venda aprovada!" já tinha saído). */
export function avisoDeVendaDesfeita(nome: string, d: { titulo: string; valor: number; preco: number | null }): { titulo: string; corpo: string } {
  const cheio = d.preco && d.preco > 0 ? d.preco : d.valor > 0 ? Math.round((d.valor / PARTE_DO_BARBEIRO) * 100) / 100 : 0
  const primeiro = nome.split(' ')[0]
  return { titulo: '↩️ Venda desfeita', corpo: cheio > 0 ? `${d.titulo} · ${reais(cheio)} (${primeiro})` : `${d.titulo} (${primeiro})` }
}

