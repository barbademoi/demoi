/**
 * BARBERMETA 2.0 · TURBO DE VENDAS (servidor).
 *
 * Liga as vendas de extras (tarefix.plano_vendas_registros, o antigo
 * Extrafix) à campanha de pontos do BarberMeta (public.controle_diario):
 *
 *  - Toda venda gravada ou desfeita (toque do barbeiro no app de vendas,
 *    correção do dono, lançamento do dia no 2.0 ou relatório do sistema)
 *    recalcula os pontos daquele barbeiro naquele dia, nos serviços da
 *    campanha que estão ligados a um extra do catálogo.
 *  - O ponto automático leva lancado_por = 'vendas'. Lançamento à mão maior
 *    ou igual às vendas fica como está (nunca conta em dobro).
 *  - Só vale para barbearias com a ligação ativa (bm2_vendas_ligacao) e dos
 *    dias a partir de `desde`: o passado não muda.
 *
 * Nada aqui calcula comissão do BarberMeta. O valor gravado em cada venda é
 * o mesmo que o app de vendas já gravava (preço e comissão do catálogo); com o
 * relatório do sistema, o preço é o que o cliente pagou e a comissão segue a
 * regra do catálogo do dono (igual à do sistema).
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { cicloDeData } from '@/lib/ciclo'
import { valorDaVenda, type CatalogoValor, type PontosCampanhaTela } from '@/lib/tarefix/planoVendasRegras'
import { camposParaPlano, type ItemCatalogo as LinhaCatalogo } from '@/lib/tarefix/catalogoRegras'
import { configPush } from '@/lib/push/config'
import { enviar as enviarTarefix, inscricoesDoColaborador } from '@/lib/tarefix/push'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'
import { casarPorNome } from './fase3Regras'
import { empresaDoDono } from './fase3'
import { idDaEquipe, type LinhaLida, type TipoItem } from './arquivoReceita'
import { normalizar } from './arquivoPartes'
import {
  NOME_TURBO, acertarValores, chaveServico, conferirVendas, coberturaDoRelatorio, ehProdutoGenerico, extraDoItem, extrasDasLinhas, limparProdutos, liquidoDosProdutos, listaDeVendas,
  pctDosProdutos, pontoConferido, pontoDoDia, produtosNovosDoRelatorio, servicoDoExtra,
  type CoberturaDoRelatorio, type ConferenciaVendas, type EntidadeResumo, type ExtraDoRelatorio, type ItemCatalogo, type RegistroComValor, type RegistroVenda,
  type ServicoCampanha, type ValorDoCatalogo,
} from './turbo'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tf = any

export type Ligacao = { barbeariaId: string; empresaId: string; desde: string; ativo: boolean }

const hojeSP = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })

function deLinha(r: { barbearia_id: string; empresa_id: string; desde: string; ativo: boolean } | null): Ligacao | null {
  return r ? { barbeariaId: r.barbearia_id, empresaId: r.empresa_id, desde: String(r.desde).slice(0, 10), ativo: r.ativo !== false } : null
}

export async function ligacaoDaBarbearia(barbeariaId: string, admin: Admin = createAdminClient()): Promise<Ligacao | null> {
  const { data } = await admin.from('bm2_vendas_ligacao').select('barbearia_id, empresa_id, desde, ativo').eq('barbearia_id', barbeariaId).maybeSingle()
  return deLinha(data)
}

export async function ligacaoDaEmpresa(empresaId: string, admin: Admin = createAdminClient()): Promise<Ligacao | null> {
  const { data } = await admin.from('bm2_vendas_ligacao').select('barbearia_id, empresa_id, desde, ativo').eq('empresa_id', empresaId).eq('ativo', true).limit(1)
  return deLinha(((data ?? []) as never[])[0] ?? null)
}

/**
 * Liga o Turbo de uma barbearia do 2.0 à empresa de vendas do dono. A partir
 * de `desde` (hoje, se não disser), as vendas viram pontos.
 */
export async function ligarTurbo(barbeariaId: string, desde?: string, admin: Admin = createAdminClient()): Promise<{ ok: true; ligacao: Ligacao } | { ok: false; erro: string }> {
  const atual = await ligacaoDaBarbearia(barbeariaId, admin)
  if (atual?.ativo) return { ok: true, ligacao: atual }
  const empresa = await empresaDoDono(admin, barbeariaId)
  if (!empresa) return { ok: false, erro: 'Não achei o plano de vendas desta barbearia.' }
  const linha = { barbearia_id: barbeariaId, empresa_id: empresa.id, desde: atual?.desde ?? desde ?? hojeSP(), ativo: true, atualizado_em: new Date().toISOString() }
  const { error } = await admin.from('bm2_vendas_ligacao').upsert(linha, { onConflict: 'barbearia_id' })
  if (error) return { ok: false, erro: 'Não deu para ligar agora. Tente de novo.' }
  return { ok: true, ligacao: deLinha(linha)! }
}

// ── Quem é quem ─────────────────────────────────────────────────────────────

type Equipe = {
  barbeiros: { id: string; nome: string; link_codigo: string }[]
  colabs: { id: string; nome: string; token_acesso: string }[]
  colabDoBarbeiro: Map<string, string>
  barbeiroDoColab: Map<string, string>
}

async function equipeDaLigacao(lig: Ligacao, admin: Admin, tf: Tf): Promise<Equipe> {
  const [{ data: bs }, { data: cs }, { data: vinc }] = await Promise.all([
    admin.from('barbeiros').select('id, nome, link_codigo').eq('barbearia_id', lig.barbeariaId).eq('ativo', true),
    tf.from('colaboradores').select('id, nome, token_acesso').eq('empresa_id', lig.empresaId).eq('ativo', true).eq('eh_dono', false),
    admin.from('bm2_vinculos_apps').select('barbeiro_id, colaborador_id').eq('barbearia_id', lig.barbeariaId),
  ])
  const barbeiros = (bs ?? []) as Equipe['barbeiros']
  const colabs = (cs ?? []) as Equipe['colabs']
  const escolhas = new Map<string, string | null>(((vinc ?? []) as { barbeiro_id: string; colaborador_id: string | null }[]).map((v) => [v.barbeiro_id, v.colaborador_id]))
  const casados = casarPorNome(barbeiros, colabs, escolhas)
  const colabDoBarbeiro = new Map<string, string>()
  const barbeiroDoColab = new Map<string, string>()
  for (const [bid, c] of Array.from(casados.entries())) {
    if (!c.colaboradorId) continue
    colabDoBarbeiro.set(bid, c.colaboradorId)
    barbeiroDoColab.set(c.colaboradorId, bid)
  }
  return { barbeiros, colabs, colabDoBarbeiro, barbeiroDoColab }
}

// ── Campanha e mapa extra → serviço ─────────────────────────────────────────

type Campanha = { id: string; servicos: ServicoCampanha[] }
/** Campanhas já buscadas (por ciclo) e o dia de fechamento da barbearia. */
type CacheCampanha = Map<string, Campanha | null> & { fechamento?: number }

async function campanhaDoDia(barbeariaId: string, data: string, admin: Admin, cache?: CacheCampanha): Promise<Campanha | null> {
  let fechamento = cache?.fechamento
  if (fechamento === undefined) {
    const { data: b } = await admin.from('barbearias').select('dia_fechamento').eq('id', barbeariaId).maybeSingle()
    fechamento = (b as { dia_fechamento?: number | null } | null)?.dia_fechamento ?? 1
    if (cache) cache.fechamento = fechamento
  }
  const ciclo = cicloDeData(new Date(`${data}T12:00:00`), fechamento)
  const k = `${ciclo.anoRef}-${ciclo.mesRef}`
  if (cache?.has(k)) return cache.get(k) ?? null
  const { data: c } = await admin.from('campanha').select('id, ativo').eq('barbearia_id', barbeariaId).eq('mes', ciclo.mesRef).eq('ano', ciclo.anoRef).maybeSingle()
  let out: Campanha | null = null
  if (c && (c as { ativo?: boolean }).ativo !== false) {
    const { data: s } = await admin.from('campanha_servicos').select('id, nome, pontos').eq('campanha_id', (c as { id: string }).id)
    out = { id: (c as { id: string }).id, servicos: ((s ?? []) as ServicoCampanha[]).map((x) => ({ ...x, pontos: Number(x.pontos) || 0 })) }
  }
  cache?.set(k, out)
  return out
}

type Catalogo = (ItemCatalogo & CatalogoValor & { ativo: boolean; rapido?: boolean | null; frase?: string | null })[]

const CAMPOS_CATALOGO = 'id, nome, natureza, preco, comissao_pct, comissao, incluso_clube, ativo, ordem, rapido, frase'

async function catalogoDaEmpresa(empresaId: string, tf: Tf): Promise<Catalogo> {
  const { data } = await tf.from('extrafix_catalogo').select(CAMPOS_CATALOGO).eq('empresa_id', empresaId).order('ordem')
  return (data ?? []) as Catalogo
}

const numOuNull = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v))

/**
 * Extra sem preço (Marketing, por exemplo): não é venda, não aparece no
 * relatório do sistema e não tem como ser conferido. O serviço da campanha
 * dele fica "só pontos": o barbeiro marca na tela dele e o relatório não mexe.
 */
function soPontos(c: { natureza?: string | null; preco?: unknown }): boolean {
  return c.natureza !== 'produto' && !((numOuNull(c.preco) ?? 0) > 0)
}

/** O que o catálogo diz de cada item: preço cheio e comissão (% ou R$). */
function valoresDoCatalogo(catalogo: Catalogo): Map<string, ValorDoCatalogo> {
  return new Map(catalogo.map((c) => [c.id, { preco: numOuNull(c.preco), pct: numOuNull(c.comissao_pct), fixa: numOuNull(c.comissao), produto: c.natureza === 'produto' }]))
}

/**
 * Em que serviço da campanha cada extra pontua (catálogo → chave do serviço).
 * Extra novo ganha o serviço de nome parecido e fica gravado; o dono pode
 * trocar na tela do Turbo.
 */
export async function mapaDoTurbo(lig: Ligacao, servicos: ServicoCampanha[], catalogo: Catalogo, admin: Admin): Promise<Map<string, string | null>> {
  const { data } = await admin.from('bm2_vendas_mapa').select('catalogo_id, servico_chave').eq('barbearia_id', lig.barbeariaId)
  const mapa = new Map<string, string | null>(((data ?? []) as { catalogo_id: string; servico_chave: string | null }[]).map((r) => [r.catalogo_id, r.servico_chave]))
  const novos = catalogo.filter((c) => !mapa.has(c.id))
  if (novos.length > 0 && servicos.length > 0) {
    const linhas = novos.map((c) => {
      const s = servicoDoExtra(c, servicos)
      const chave = s ? chaveServico(s.nome) : null
      mapa.set(c.id, chave)
      return { barbearia_id: lig.barbeariaId, catalogo_id: c.id, servico_chave: chave, manual: false, atualizado_em: new Date().toISOString() }
    })
    await admin.from('bm2_vendas_mapa').upsert(linhas, { onConflict: 'barbearia_id,catalogo_id', ignoreDuplicates: true })
  }
  // Extra sem preço não liga o serviço às vendas (o que está gravado fica).
  for (const c of catalogo) if (soPontos(c) && mapa.get(c.id)) mapa.set(c.id, null)
  return mapa
}

/** Serviços da campanha que vêm das vendas (id do serviço → chave). */
function servicosLigados(servicos: ServicoCampanha[], mapa: Map<string, string | null>): Map<string, string> {
  const chaves = new Set(Array.from(mapa.values()).filter((v): v is string => Boolean(v)))
  const out = new Map<string, string>()
  for (const s of servicos) {
    const k = chaveServico(s.nome)
    if (chaves.has(k)) out.set(s.id, k)
  }
  return out
}

// ── Recalcular os pontos de um dia ──────────────────────────────────────────

async function registrosDoDia(tf: Tf, colaboradorId: string, data: string) {
  const { data: regs } = await tf.from('plano_vendas_registros').select('id, item_id, criado_em, pelo_sistema').eq('colaborador_id', colaboradorId).eq('data', data)
  const lista = (regs ?? []) as { id: string; item_id: string; criado_em: string; pelo_sistema: boolean }[]
  const ids = Array.from(new Set(lista.map((r) => r.item_id)))
  const { data: itens } = ids.length ? await tf.from('plano_vendas_itens').select('id, catalogo_id').in('id', ids) : { data: [] }
  const catDoItem = new Map(((itens ?? []) as { id: string; catalogo_id: string | null }[]).map((i) => [i.id, i.catalogo_id]))
  return lista.map((r) => ({ ...r, catalogo_id: catDoItem.get(r.item_id) ?? null }))
}

async function recalcularDia(o: {
  lig: Ligacao; admin: Admin; tf: Tf; barbeiroId: string; colaboradorId: string; data: string
  campanha: Campanha; mapa: Map<string, string | null>
}): Promise<void> {
  const ligados = servicosLigados(o.campanha.servicos, o.mapa)
  if (ligados.size === 0) return
  const regs = await registrosDoDia(o.tf, o.colaboradorId, o.data)
  const porChave = new Map<string, number>()
  for (const r of regs) {
    const chave = r.catalogo_id ? o.mapa.get(r.catalogo_id) : null
    if (chave) porChave.set(chave, (porChave.get(chave) ?? 0) + 1)
  }
  const { data: ex } = await o.admin.from('controle_diario').select('id, servico_id, quantidade, lancado_por')
    .eq('barbeiro_id', o.barbeiroId).eq('data', o.data).in('servico_id', Array.from(ligados.keys()))
  const existente = new Map(((ex ?? []) as { id: string; servico_id: string; quantidade: number; lancado_por: string | null }[]).map((r) => [r.servico_id, r]))
  let algum = false
  for (const [servicoId, chave] of Array.from(ligados.entries())) {
    const n = porChave.get(chave) ?? 0
    if (n > 0) algum = true
    const e = existente.get(servicoId) ?? null
    const passo = pontoDoDia(e, n)
    if (passo.acao === 'gravar') {
      await o.admin.from('controle_diario').upsert({
        barbeiro_id: o.barbeiroId, campanha_id: o.campanha.id, data: o.data, servico_id: servicoId,
        quantidade: passo.quantidade, lancado_por: 'vendas',
      }, { onConflict: 'barbeiro_id,data,servico_id' })
    } else if (passo.acao === 'apagar' && e) {
      await o.admin.from('controle_diario').delete().eq('id', e.id).eq('lancado_por', 'vendas')
    }
  }
  if (algum) await o.admin.from('dias_sem_pontuacao').delete().eq('barbeiro_id', o.barbeiroId).eq('data', o.data)
}

/** As vendas gravadas de alguns colaboradores num período (com o extra do catálogo de cada uma). */
async function registrosDoPeriodo(tf: Tf, colaboradores: string[], de: string, ate: string): Promise<RegistroVenda[]> {
  if (colaboradores.length === 0 || de > ate) return []
  const lista: { id: string; item_id: string; colaborador_id: string; data: string; criado_em: string; pelo_sistema: boolean | null }[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await tf.from('plano_vendas_registros').select('id, item_id, colaborador_id, data, criado_em, pelo_sistema')
      .in('colaborador_id', colaboradores).gte('data', de).lte('data', ate).order('id').range(desde, desde + 999)
    if (error) throw new Error(`vendas do período: ${error.message}`)
    const pagina = (data ?? []) as typeof lista
    lista.push(...pagina)
    if (pagina.length < 1000) break
  }
  const ids = Array.from(new Set(lista.map((r) => r.item_id)))
  const catDoItem = new Map<string, string | null>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data: itens } = await tf.from('plano_vendas_itens').select('id, catalogo_id').in('id', ids.slice(i, i + 200))
    for (const it of (itens ?? []) as { id: string; catalogo_id: string | null }[]) catDoItem.set(it.id, it.catalogo_id)
  }
  return lista.map((r) => ({
    id: r.id, colaboradorId: r.colaborador_id, data: r.data, catalogoId: catDoItem.get(r.item_id) ?? null,
    criadoEm: r.criado_em, peloSistema: Boolean(r.pelo_sistema),
  }))
}

/**
 * Refaz os pontos de um barbeiro em vários dias com poucas consultas. Nos
 * dias `conferidos` (o relatório do sistema manda) o ponto acompanha as
 * vendas; nos outros vale a regra de sempre (lançado à mão maior fica).
 * Devolve quantos pontos mudaram (positivo ou negativo).
 */
async function recalcularPeriodo(o: {
  lig: Ligacao; admin: Admin; tf: Tf; barbeiroId: string; colaboradorId: string; datas: string[]
  /** Dias conferidos com o relatório e os extras que ele mostra (ids do catálogo). */
  conferidos?: { inicio: string; fim: string; vistos?: string[] } | null; catalogo: Catalogo
  cache: CacheCampanha; mapas: Map<string, Map<string, string | null>>
}): Promise<number> {
  const datas = Array.from(new Set(o.datas)).filter((d) => d >= o.lig.desde).sort()
  if (datas.length === 0) return 0
  const doDia = new Map<string, { campanha: Campanha; mapa: Map<string, string | null>; ligados: Map<string, string> }>()
  for (const d of datas) {
    const campanha = await campanhaDoDia(o.lig.barbeariaId, d, o.admin, o.cache)
    if (!campanha) continue
    let mapa = o.mapas.get(campanha.id)
    if (!mapa) {
      mapa = await mapaDoTurbo(o.lig, campanha.servicos, o.catalogo, o.admin)
      o.mapas.set(campanha.id, mapa)
    }
    const ligados = servicosLigados(campanha.servicos, mapa)
    if (ligados.size > 0) doDia.set(d, { campanha, mapa, ligados })
  }
  if (doDia.size === 0) return 0
  const dias = Array.from(doDia.keys())
  const de = dias[0]
  const ate = dias[dias.length - 1]
  const servicoIds = Array.from(new Set(Array.from(doDia.values()).flatMap((x) => Array.from(x.ligados.keys()))))
  const [regs, { data: ex }] = await Promise.all([
    registrosDoPeriodo(o.tf, [o.colaboradorId], de, ate),
    o.admin.from('controle_diario').select('id, data, servico_id, quantidade, lancado_por')
      .eq('barbeiro_id', o.barbeiroId).gte('data', de).lte('data', ate).in('servico_id', servicoIds),
  ])
  const existente = new Map(((ex ?? []) as { id: string; data: string; servico_id: string; quantidade: number; lancado_por: string | null }[])
    .map((r) => [`${r.data}|${r.servico_id}`, r]))

  const gravar: Record<string, unknown>[] = []
  const apagarAutomatico: string[] = []
  const apagarQualquer: string[] = []
  const comVendas: string[] = []
  let delta = 0
  for (const [d, x] of Array.from(doDia.entries())) {
    const porChave = new Map<string, number>()
    for (const r of regs) {
      if (r.data !== d || !r.catalogoId) continue
      const chave = x.mapa.get(r.catalogoId)
      if (chave) porChave.set(chave, (porChave.get(chave) ?? 0) + 1)
    }
    const diaConferido = Boolean(o.conferidos && d >= o.conferidos.inicio && d <= o.conferidos.fim)
    // Só manda o relatório no que ele mostra: item que nunca aparece nele
    // (Marketing, por exemplo) segue a regra de sempre e nunca perde o que foi lançado.
    const visiveis = o.conferidos?.vistos
      ? new Set(o.conferidos.vistos.map((cat) => x.mapa.get(cat)).filter((ch): ch is string => Boolean(ch)))
      : null
    let algum = false
    for (const [servicoId, chave] of Array.from(x.ligados.entries())) {
      const n = porChave.get(chave) ?? 0
      if (n > 0) algum = true
      const conferido = diaConferido && (!visiveis || visiveis.has(chave))
      const e = existente.get(`${d}|${servicoId}`) ?? null
      const passo = conferido ? pontoConferido(e, n) : pontoDoDia(e, n)
      const pontos = x.campanha.servicos.find((s) => s.id === servicoId)?.pontos ?? 0
      const antes = e ? Number(e.quantidade) || 0 : 0
      if (passo.acao === 'gravar') {
        gravar.push({ barbeiro_id: o.barbeiroId, campanha_id: x.campanha.id, data: d, servico_id: servicoId, quantidade: passo.quantidade, lancado_por: 'vendas' })
        delta += (passo.quantidade - antes) * pontos
      } else if (passo.acao === 'apagar' && e) {
        if (conferido) apagarQualquer.push(e.id)
        else if (e.lancado_por === 'vendas') apagarAutomatico.push(e.id)
        else continue
        delta -= antes * pontos
      }
    }
    if (algum) comVendas.push(d)
  }
  if (gravar.length) {
    const { error } = await o.admin.from('controle_diario').upsert(gravar, { onConflict: 'barbeiro_id,data,servico_id' })
    if (error) console.error('[turbo] pontos do período:', error)
  }
  if (apagarAutomatico.length) await o.admin.from('controle_diario').delete().in('id', apagarAutomatico).eq('lancado_por', 'vendas')
  if (apagarQualquer.length) await o.admin.from('controle_diario').delete().in('id', apagarQualquer).eq('barbeiro_id', o.barbeiroId)
  if (comVendas.length) await o.admin.from('dias_sem_pontuacao').delete().eq('barbeiro_id', o.barbeiroId).in('data', comVendas)
  return delta
}

/** Recalcula os pontos dos dias de um barbeiro (a partir do `desde`). */
async function recalcularDias(lig: Ligacao, barbeiroId: string, colaboradorId: string, datas: string[], admin: Admin, tf: Tf, catalogo?: Catalogo) {
  const cat = catalogo ?? await catalogoDaEmpresa(lig.empresaId, tf)
  await recalcularPeriodo({ lig, admin, tf, barbeiroId, colaboradorId, datas, catalogo: cat, cache: new Map(), mapas: new Map() })
}

/**
 * Depois de qualquer venda gravada ou desfeita no app de vendas: refaz os
 * pontos daquele dia. Nunca derruba a venda (erro só vai para o log).
 */
export async function depoisDeMudarVenda(empresaId: string, colaboradorId: string, data: string): Promise<void> {
  try {
    const admin = createAdminClient()
    const lig = await ligacaoDaEmpresa(empresaId, admin)
    if (!lig || data < lig.desde) return
    const tf = createTarefixAdmin()
    const eq = await equipeDaLigacao(lig, admin, tf)
    const barbeiroId = eq.barbeiroDoColab.get(colaboradorId)
    if (!barbeiroId) return
    await recalcularDias(lig, barbeiroId, colaboradorId, [data], admin, tf)
  } catch (e) {
    console.error('[turbo] pontos da venda:', e)
  }
}

// ── O barbeiro lança o dia no 2.0 ───────────────────────────────────────────

export type TurboDoDia = {
  lig: Ligacao
  colaboradorId: string
  campanha: Campanha
  mapa: Map<string, string | null>
  /** Serviços da campanha que vêm das vendas (id → chave). */
  ligados: Map<string, string>
  catalogo: Catalogo
}

/** O Turbo de um barbeiro num dia: null quando não vale (sem ligação, dia antigo, sem plano de vendas). */
export async function turboDoBarbeiro(barbeariaId: string, barbeiroId: string, data: string, admin: Admin = createAdminClient()): Promise<TurboDoDia | null> {
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo || data < lig.desde) return null
  const tf = createTarefixAdmin()
  const eq = await equipeDaLigacao(lig, admin, tf)
  const colaboradorId = eq.colabDoBarbeiro.get(barbeiroId)
  if (!colaboradorId) return null
  const campanha = await campanhaDoDia(barbeariaId, data, admin)
  if (!campanha) return null
  const catalogo = await catalogoDaEmpresa(lig.empresaId, tf)
  const mapa = await mapaDoTurbo(lig, campanha.servicos, catalogo, admin)
  const ligados = servicosLigados(campanha.servicos, mapa)
  if (ligados.size === 0) return null
  return { lig, colaboradorId, campanha, mapa, ligados, catalogo }
}

/** Ids dos serviços da campanha de hoje que vêm das vendas (para a tela do barbeiro). */
export async function servicosDoTurboHoje(barbeariaId: string, barbeiroId: string, hojeIso: string): Promise<string[]> {
  try {
    const t = await turboDoBarbeiro(barbeariaId, barbeiroId, hojeIso)
    return t ? Array.from(t.ligados.keys()) : []
  } catch {
    return []
  }
}

/** O item do plano do barbeiro para aquele extra (cria um escondido quando ele não tem). */
async function itemDoPlano(tf: Tf, lig: Ligacao, colaboradorId: string, extra: Catalogo[number]): Promise<{ id: string; comissao: number | string | null; preco: number | string | null } | null> {
  const { data: tem } = await tf.from('plano_vendas_itens').select('id, comissao, preco, ativo').eq('colaborador_id', colaboradorId).eq('catalogo_id', extra.id).order('ativo', { ascending: false }).limit(1)
  const achado = ((tem ?? []) as { id: string; comissao: number | string | null; preco: number | string | null }[])[0]
  if (achado) return achado
  const { data: novo, error } = await tf.from('plano_vendas_itens').insert({
    empresa_id: lig.empresaId, colaborador_id: colaboradorId, titulo: extra.nome, dica: null, tipo: 'mes', dias_semana: [],
    meta_mes: null, ativo: false, ordem: 999, catalogo_id: extra.id, preco: extra.preco ?? null,
    natureza: extra.natureza === 'produto' ? 'produto' : 'servico', comissao: extra.comissao ?? null,
  }).select('id, comissao, preco').single()
  if (error) {
    console.error('[turbo] item do plano:', error)
    return null
  }
  return novo as { id: string; comissao: number | string | null; preco: number | string | null }
}

function valorDe(extra: Catalogo[number], item: { comissao: number | string | null; preco: number | string | null }, doRelatorio?: number) {
  const semPreco = extra.preco === null || extra.preco === undefined || extra.preco === ''
  if (semPreco && doRelatorio && doRelatorio > 0) return { preco: doRelatorio, comissao: 0 }
  const v = valorDaVenda({ comissao: item.comissao, preco: item.preco, comissao_por_pct: extra.comissao_pct !== null && extra.comissao_pct !== undefined && extra.comissao_pct !== '' }, extra, 0)
  return { preco: v.preco, comissao: v.comissao }
}

/**
 * O barbeiro (ou o dono) disse quantas vendas daquele serviço teve no dia:
 * grava as que faltam ou tira as últimas, e refaz os pontos do dia.
 */
export async function ajustarVendasDoDia(t: TurboDoDia, barbeiroId: string, data: string, quantidades: { servicoId: string; quantidade: number }[], quem: 'barbeiro' | 'dono', admin: Admin = createAdminClient()): Promise<void> {
  const tf = createTarefixAdmin()
  const regs = await registrosDoDia(tf, t.colaboradorId, data)
  const ordemCat = new Map(t.catalogo.map((c, i) => [c.id, i]))
  for (const q of quantidades) {
    const chave = t.ligados.get(q.servicoId)
    if (!chave) continue
    const extras = t.catalogo.filter((c) => t.mapa.get(c.id) === chave).sort((a, b) => (ordemCat.get(a.id) ?? 0) - (ordemCat.get(b.id) ?? 0))
    if (extras.length === 0) continue
    const ids = new Set(extras.map((e) => e.id))
    const doServico = regs.filter((r) => r.catalogo_id && ids.has(r.catalogo_id))
    const desejado = Math.max(0, Math.min(99, Math.round(Number(q.quantidade) || 0)))
    const diff = desejado - doServico.length
    if (diff > 0) {
      // ponto de "produto" lançado à mão: vai para o produto genérico (o relatório troca pelo produto certo)
      const extra = extras.find((e) => e.ativo && ehProdutoGenerico(e)) ?? extras.find((e) => e.ativo) ?? extras[0]
      const item = await itemDoPlano(tf, t.lig, t.colaboradorId, extra)
      if (!item) continue
      const v = valorDe(extra, item)
      const linhas = Array.from({ length: diff }, () => ({
        empresa_id: t.lig.empresaId, colaborador_id: t.colaboradorId, item_id: item.id, data,
        preco: v.preco, comissao: v.comissao, assinante: false, desconto_pct: 0, pelo_dono: quem === 'dono',
      }))
      const { error } = await tf.from('plano_vendas_registros').insert(linhas)
      if (error) console.error('[turbo] gravar vendas do dia:', error)
    } else if (diff < 0) {
      // tira primeiro as tocadas à mão mais novas; as do relatório por último
      const fora = doServico.slice().sort((a, b) => Number(a.pelo_sistema) - Number(b.pelo_sistema) || b.criado_em.localeCompare(a.criado_em)).slice(0, -diff).map((r) => r.id)
      if (fora.length) await tf.from('plano_vendas_registros').delete().in('id', fora).eq('colaborador_id', t.colaboradorId)
    }
  }
  await recalcularDia({ lig: t.lig, admin, tf, barbeiroId, colaboradorId: t.colaboradorId, data, campanha: t.campanha, mapa: t.mapa })
}

// ── Relatório do sistema ────────────────────────────────────────────────────

export type ResumoExtras = {
  /** Vendas de extras que o relatório mostra (a partir do `desde`). */
  vendas: number
  /** Faltam gravar: entram ao salvar. */
  entram: number
  /** Gravadas a mais do que o relatório mostra: saem ao salvar. */
  saem: number
  barbeiros: number
  desde: string
  /** O relatório vai até hoje (hoje só entra; o que passar é conferido no próximo). */
  hoje: boolean
  /** Extras com vendas gravadas que o relatório não mostra: ficam como estão. */
  naoAchados: string[]
}

/** O produto genérico do catálogo ("Produto vendido"), criado quando o relatório traz produto e o catálogo não tem nenhum. */
async function garantirProdutoGenerico(tf: Tf, lig: Ligacao, catalogo: Catalogo): Promise<Catalogo> {
  if (catalogo.some((c) => c.natureza === 'produto')) return catalogo
  const { data, error } = await tf.from('extrafix_catalogo').insert({
    empresa_id: lig.empresaId, nome: 'Produto vendido', natureza: 'produto', preco: null, rapido: false, ativo: true, ordem: 999,
  }).select('id, nome, natureza, preco, comissao_pct, comissao, incluso_clube, ativo, ordem').single()
  if (error || !data) return catalogo
  return [...catalogo, data as Catalogo[number]]
}

/**
 * Cada produto que o relatório mostra entra no catálogo do Turbo (nome e
 * preço do sistema; comissão em % igual à dos outros produtos ou à do quadro
 * do relatório). Assim o barbeiro lança o produto certo e a conferência casa
 * produto por produto.
 */
async function garantirProdutosDoRelatorio(tf: Tf, lig: Ligacao, catalogo: Catalogo, linhas: LinhaLida[], tipos: Map<string, TipoItem>, entidades: EntidadeResumo[]): Promise<Catalogo> {
  const todos = await catalogoDaEmpresa(lig.empresaId, tf)
  const novos = produtosNovosDoRelatorio(linhas, tipos, todos)
  if (!novos.length) return catalogo
  const pct = pctDosProdutos(todos, entidades)
  const ordem = Math.max(500, ...todos.map((c) => Number(c.ordem) || 0)) + 1
  const { data, error } = await tf.from('extrafix_catalogo').insert(novos.map((n, k) => ({
    empresa_id: lig.empresaId, nome: n.nome, natureza: 'produto', preco: n.preco, comissao_pct: pct, comissao: null,
    rapido: false, ativo: true, ordem: ordem + k,
  }))).select(CAMPOS_CATALOGO)
  if (error) {
    console.error('[turbo] produtos do relatório:', error)
    return catalogo
  }
  return [...catalogo, ...((data ?? []) as Catalogo)]
}

/**
 * Os produtos do catálogo na tela de vendas de cada barbeiro, sem meta: ele
 * toca quando vende, a comissão conta e vira ponto na campanha. Produto que o
 * dono já pôs no plano dele (com meta) fica como está.
 */
async function produtosNosPlanos(tf: Tf, lig: Ligacao, eq: Equipe, catalogo: Catalogo): Promise<number> {
  const produtos = catalogo.filter((c) => c.ativo && c.natureza === 'produto' && !ehProdutoGenerico(c))
  const colabs = eq.colabs.map((c) => c.id)
  if (!produtos.length || !colabs.length) return 0
  const { data: tem } = await tf.from('plano_vendas_itens').select('id, colaborador_id, catalogo_id, ativo, meta_mes, sem_meta')
    .in('colaborador_id', colabs).in('catalogo_id', produtos.map((p) => p.id))
  const existentes = (tem ?? []) as { id: string; colaborador_id: string; catalogo_id: string; ativo: boolean; meta_mes: number | null; sem_meta: boolean }[]
  const ja = new Set(existentes.map((i) => `${i.colaborador_id}|${i.catalogo_id}`))
  // o item escondido que a conferência criou (sem meta, pausado) passa a aparecer
  const acordar = existentes.filter((i) => !i.ativo && i.meta_mes === null).map((i) => i.id)
  if (acordar.length) await tf.from('plano_vendas_itens').update({ ativo: true, sem_meta: true }).in('id', acordar)
  const linhas = colabs.flatMap((colab) => produtos
    .filter((p) => !ja.has(`${colab}|${p.id}`))
    .map((p, k) => ({
      ...camposParaPlano(p as unknown as LinhaCatalogo), empresa_id: lig.empresaId, colaborador_id: colab, catalogo_id: p.id,
      tipo: 'mes', dias_semana: [], meta_mes: null, ativo: true, ordem: 900 + k, sem_meta: true,
    })))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await tf.from('plano_vendas_itens').insert(linhas.slice(i, i + 500))
    if (error) {
      console.error('[turbo] produtos nos planos:', error)
      break
    }
  }
  return linhas.length + acordar.length
}

/** O produto de cada barbeiro no quadro de resumo do relatório (já sem o desconto do clube). */
function produtosDoQuadro(entidades: EntidadeResumo[], equipe: { id: string; nome: string }[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const e of entidades) {
    const v = Number(e.valores.produtos ?? 0)
    if (!(v > 0)) continue
    const id = idDaEquipe(e.nome, equipe)
    if (id) out.set(id, Math.round(((out.get(id) ?? 0) + v) * 100) / 100)
  }
  return out
}

/** O que fica guardado entre a leitura do relatório e o dono salvar. */
type Pendente = { extras: ExtraDoRelatorio[]; cobertura?: CoberturaDoRelatorio; hojeIso?: string; lidoEm?: string }

/** Confere as vendas do relatório com as gravadas (só a conta; não grava nada). */
async function conferir(lig: Ligacao, eq: Equipe, tf: Tf, p: Pendente, lidoEm: string, hojeIso: string): Promise<ConferenciaVendas> {
  const datas = p.extras.map((e) => e.data)
  if (p.cobertura?.inicio) datas.push(p.cobertura.inicio)
  if (p.cobertura?.fim) datas.push(p.cobertura.fim)
  const validas = datas.filter((d) => d >= lig.desde && d <= hojeIso).sort()
  const barbeiros = new Set([...p.extras.map((e) => e.barbeiroId), ...(p.cobertura?.barbeiros ?? [])])
  const colabs = Array.from(barbeiros).map((b) => eq.colabDoBarbeiro.get(b)).filter((c): c is string => Boolean(c))
  const catalogo = await catalogoDaEmpresa(lig.empresaId, tf)
  const semPreco = new Set(catalogo.filter(soPontos).map((c) => c.id))
  const registros = (validas.length ? await registrosDoPeriodo(tf, colabs, validas[0], validas[validas.length - 1]) : [])
    .filter((r) => !r.catalogoId || !semPreco.has(r.catalogoId))
  return conferirVendas({
    extras: p.extras, registros, cobertura: p.cobertura ?? null, colabDoBarbeiro: eq.colabDoBarbeiro,
    desde: lig.desde, hojeIso, lidoEm,
    genericos: catalogo.filter(ehProdutoGenerico).map((c) => c.id),
    produtos: catalogo.filter((c) => c.natureza === 'produto').map((c) => c.id),
  })
}

/**
 * Na leitura do relatório: acha as vendas de extras de cada barbeiro, confere
 * com o que já está gravado e guarda para aplicar quando o dono salvar.
 * Devolve o resumo para a tela (quantas entram e quantas saem).
 */
export async function prepararExtrasDoRelatorio(
  barbeariaId: string,
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  hojeIso: string,
  /** Quadro de resumo do relatório (por profissional), quando tem. */
  entidades: EntidadeResumo[] = [],
): Promise<ResumoExtras | null> {
  const admin = createAdminClient()
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo) return null
  // nome do profissional grudado no nome do produto (PDF): sai
  linhas = limparProdutos(linhas, tipos, [...equipe.map((e) => e.nome), ...entidades.map((e) => e.nome)])
  const tf = createTarefixAdmin()
  let todos = await catalogoDaEmpresa(lig.empresaId, tf)
  let catalogo = todos.filter((c) => c.ativo && !soPontos(c))
  const eq = await equipeDaLigacao(lig, admin, tf)
  const temProduto = linhas.some((l) => (l.tipo ?? tipos.get(normalizar(l.item))) === 'produto')
  let liquidos: Map<number, number> | undefined
  if (temProduto) {
    const campanha = await campanhaDoDia(barbeariaId, hojeIso, admin)
    if (campanha?.servicos.some((s) => /produto/i.test(chaveServico(s.nome)))) catalogo = await garantirProdutoGenerico(tf, lig, catalogo)
    catalogo = await garantirProdutosDoRelatorio(tf, lig, catalogo, linhas, tipos, entidades)
    todos = [...todos, ...catalogo.filter((c) => !todos.some((t) => t.id === c.id))]
    await produtosNosPlanos(tf, lig, eq, catalogo).catch((e: unknown) => console.error('[turbo] produtos nos planos:', e))
    liquidos = liquidoDosProdutos(linhas, tipos, equipe, produtosDoQuadro(entidades, equipe))
  }
  const extras = extrasDasLinhas(linhas, tipos, equipe, catalogo, hojeIso, lig.desde, liquidos)
  const cobertura = coberturaDoRelatorio(linhas, tipos, equipe, catalogo, hojeIso)
  const lidoEm = new Date().toISOString()
  const pendente: Pendente = { extras, cobertura, hojeIso, lidoEm }
  await admin.from('bm2_vendas_pendentes').upsert({ barbearia_id: barbeariaId, dados: pendente, criado_em: lidoEm }, { onConflict: 'barbearia_id' })

  const conf = await conferir(lig, eq, tf, pendente, lidoEm, hojeIso)
  const nomes = new Map(todos.map((c) => [c.id, c.nome]))
  return {
    vendas: extras.reduce((s, e) => s + e.quantidade, 0),
    entram: conf.entra.reduce((s, e) => s + e.quantidade, 0),
    saem: conf.sai.reduce((s, e) => s + e.ids.length, 0),
    barbeiros: new Set([...conf.entra.map((e) => e.barbeiroId), ...conf.sai.map((e) => e.barbeiroId)]).size,
    desde: lig.desde,
    hoje: (cobertura.fim ?? '') >= hojeIso,
    naoAchados: conf.naoAchados.map((id) => nomes.get(id)).filter((n): n is string => Boolean(n)),
  }
}

/**
 * A leitura não bateu com o quadro de resumo (trava): nada de vendas a
 * aplicar, nem as de uma leitura anterior que ainda estivesse guardada.
 */
export async function descartarExtrasPendentes(barbeariaId: string): Promise<void> {
  await createAdminClient().from('bm2_vendas_pendentes').delete().eq('barbearia_id', barbeariaId)
}

/** Validade da leitura guardada: o dono salva logo depois de ler. */
const VALIDADE_MS = 3 * 60 * 60 * 1000

type Mudancas = { entrou: { nome: string; quantidade: number }[]; saiu: { nome: string; quantidade: number }[]; pontos: number }

/**
 * Ao salvar o lançamento: confere o relatório com as vendas gravadas. O que
 * falta entra, o que passa sai (até ontem), os pontos da campanha acertam e
 * cada barbeiro recebe o aviso do que mudou.
 */
export async function aplicarExtrasPendentes(barbeariaId: string): Promise<{ novas: number; tiradas: number; barbeiros: number; acertadas: number } | null> {
  const admin = createAdminClient()
  const { data: linha } = await admin.from('bm2_vendas_pendentes').select('dados, criado_em').eq('barbearia_id', barbeariaId).maybeSingle()
  if (!linha) return null
  await admin.from('bm2_vendas_pendentes').delete().eq('barbearia_id', barbeariaId)
  const criadoEm = (linha as { criado_em: string }).criado_em
  if (Date.now() - new Date(criadoEm).getTime() > VALIDADE_MS) return null
  const dados = ((linha as { dados?: Partial<Pendente> }).dados ?? {}) as Partial<Pendente>
  const p: Pendente = {
    extras: (dados.extras ?? []).filter((e) => e && e.quantidade > 0),
    cobertura: dados.cobertura,
    hojeIso: dados.hojeIso,
    lidoEm: dados.lidoEm,
  }
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo) return null
  const tf = createTarefixAdmin()
  const [eq, catalogo] = await Promise.all([equipeDaLigacao(lig, admin, tf), catalogoDaEmpresa(lig.empresaId, tf)])
  const hojeIso = p.hojeIso ?? hojeSP()
  const lidoEm = p.lidoEm ?? new Date(criadoEm).toISOString()
  const conf = await conferir(lig, eq, tf, p, lidoEm, hojeIso)
  const extraPor = new Map(catalogo.map((c) => [c.id, c]))

  const mudou = new Map<string, Mudancas & { dias: Set<string> }>()
  const doBarbeiro = (id: string) => {
    const m = mudou.get(id) ?? { entrou: [], saiu: [], pontos: 0, dias: new Set<string>() }
    mudou.set(id, m)
    return m
  }

  for (const e of conf.entra) {
    const colab = eq.colabDoBarbeiro.get(e.barbeiroId)
    const extra = extraPor.get(e.catalogoId)
    if (!colab || !extra) continue
    const item = await itemDoPlano(tf, lig, colab, extra)
    if (!item) continue
    const linhas = e.valores.map((valor) => {
      const v = valorDe(extra, item, valor)
      return { empresa_id: lig.empresaId, colaborador_id: colab, item_id: item.id, data: e.data, preco: v.preco, comissao: v.comissao, assinante: false, desconto_pct: 0, pelo_dono: false, pelo_sistema: true }
    })
    const { error } = await tf.from('plano_vendas_registros').insert(linhas)
    if (error) {
      console.error('[turbo] vendas do relatório:', error)
      continue
    }
    const m = doBarbeiro(e.barbeiroId)
    m.entrou.push({ nome: extra.nome, quantidade: e.quantidade })
    m.dias.add(e.data)
  }

  for (const s of conf.sai) {
    const colab = eq.colabDoBarbeiro.get(s.barbeiroId)
    const extra = extraPor.get(s.catalogoId)
    if (!colab) continue
    const { error } = await tf.from('plano_vendas_registros').delete().in('id', s.ids).eq('colaborador_id', colab)
    if (error) {
      console.error('[turbo] tirar vendas a mais:', error)
      continue
    }
    const m = doBarbeiro(s.barbeiroId)
    // o produto genérico só troca de nome (vira o produto do relatório): não vira aviso de "saiu"
    if (!extra || !ehProdutoGenerico(extra)) m.saiu.push({ nome: extra?.nome ?? 'extra', quantidade: s.ids.length })
    m.dias.add(s.data)
  }

  // Valor e comissão de cada venda iguais aos do relatório (o que o sistema paga).
  let acertadas = 0
  try {
    acertadas = await acertarValoresDoRelatorio(lig, eq, tf, p, catalogo, lidoEm, hojeIso)
  } catch (e) {
    console.error('[turbo] valores do relatório:', e)
  }

  // Pontos: nos dias conferidos o ponto acompanha as vendas; nos outros, a regra de sempre.
  const cache: CacheCampanha = new Map()
  const mapas = new Map<string, Map<string, string | null>>()
  const conferidoDe = new Map(conf.conferidos.map((c) => [c.barbeiroId, c]))
  const barbeiros = new Set([...Array.from(mudou.keys()), ...Array.from(conferidoDe.keys())])
  for (const barbeiroId of Array.from(barbeiros)) {
    const colab = eq.colabDoBarbeiro.get(barbeiroId)
    if (!colab) continue
    const janela = conferidoDe.get(barbeiroId) ?? null
    const datas = Array.from(mudou.get(barbeiroId)?.dias ?? [])
    if (janela) {
      for (let d = janela.inicio; d <= janela.fim; d = diaSeguinte(d)) datas.push(d)
    }
    try {
      const conferidos = janela ? { inicio: janela.inicio, fim: janela.fim, vistos: p.cobertura?.vistos ?? [] } : null
      const delta = await recalcularPeriodo({ lig, admin, tf, barbeiroId, colaboradorId: colab, datas, conferidos, catalogo, cache, mapas })
      if (delta !== 0) doBarbeiro(barbeiroId).pontos += delta
    } catch (e) {
      console.error('[turbo] pontos da conferência:', e)
    }
  }

  const avisar = Array.from(mudou.entries()).filter(([, m]) => m.entrou.length > 0 || m.saiu.length > 0 || m.pontos !== 0)
  await avisarBarbeiros(admin, tf, barbeariaId, eq, avisar)
  const soma = (l: { quantidade: number }[]) => l.reduce((t, i) => t + i.quantidade, 0)
  return {
    novas: avisar.reduce((t, [, m]) => t + soma(m.entrou), 0),
    tiradas: avisar.reduce((t, [, m]) => t + soma(m.saiu), 0),
    barbeiros: avisar.length,
    acertadas,
  }
}

/** Grava preço e comissão do relatório nas vendas do período (só as que mudam). Devolve quantas mudaram. */
async function acertarValoresDoRelatorio(lig: Ligacao, eq: Equipe, tf: Tf, p: Pendente, catalogo: Catalogo, lidoEm: string, hojeIso: string): Promise<number> {
  const datas = p.extras.map((e) => e.data).filter((d) => d >= lig.desde && d <= hojeIso).sort()
  if (!datas.length) return 0
  const colabs = Array.from(new Set(p.extras.map((e) => eq.colabDoBarbeiro.get(e.barbeiroId)).filter((c): c is string => Boolean(c))))
  const registros = await registrosComValor(tf, colabs, datas[0], datas[datas.length - 1])
  const acertos = acertarValores({
    extras: p.extras, registros, colabDoBarbeiro: eq.colabDoBarbeiro, catalogo: valoresDoCatalogo(catalogo),
    desde: lig.desde, hojeIso, lidoEm,
  })
  let n = 0
  for (let i = 0; i < acertos.length; i += 20) {
    const feitos = await Promise.all(acertos.slice(i, i + 20).map(async (a) => {
      const { error } = await tf.from('plano_vendas_registros')
        .update({ preco: a.preco, comissao: a.comissao, assinante: a.assinante, desconto_pct: a.desconto_pct, pelo_dono: a.pelo_dono })
        .eq('id', a.id).eq('empresa_id', lig.empresaId)
      if (error) console.error('[turbo] acertar valor:', error)
      return !error
    }))
    n += feitos.filter(Boolean).length
  }
  return n
}

/** As vendas do período com preço, comissão e quem lançou (para acertar com o relatório). */
async function registrosComValor(tf: Tf, colaboradores: string[], de: string, ate: string): Promise<RegistroComValor[]> {
  if (colaboradores.length === 0 || de > ate) return []
  type Linha = { id: string; item_id: string; colaborador_id: string; data: string; criado_em: string; pelo_sistema: boolean | null; pelo_dono: boolean | null; preco: string | number | null; comissao: string | number | null; assinante: boolean | null; desconto_pct: string | number | null }
  const lista: Linha[] = []
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await tf.from('plano_vendas_registros').select('id, item_id, colaborador_id, data, criado_em, pelo_sistema, pelo_dono, preco, comissao, assinante, desconto_pct')
      .in('colaborador_id', colaboradores).gte('data', de).lte('data', ate).order('id').range(desde, desde + 999)
    if (error) throw new Error(`vendas do período: ${error.message}`)
    const pagina = (data ?? []) as Linha[]
    lista.push(...pagina)
    if (pagina.length < 1000) break
  }
  const ids = Array.from(new Set(lista.map((r) => r.item_id)))
  const catDoItem = new Map<string, string | null>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data: itens } = await tf.from('plano_vendas_itens').select('id, catalogo_id').in('id', ids.slice(i, i + 200))
    for (const it of (itens ?? []) as { id: string; catalogo_id: string | null }[]) catDoItem.set(it.id, it.catalogo_id)
  }
  return lista.map((r) => ({
    id: r.id, colaboradorId: r.colaborador_id, data: r.data, catalogoId: catDoItem.get(r.item_id) ?? null,
    criadoEm: r.criado_em, peloSistema: Boolean(r.pelo_sistema), peloDono: Boolean(r.pelo_dono),
    preco: numOuNull(r.preco), comissao: numOuNull(r.comissao), assinante: Boolean(r.assinante), descontoPct: numOuNull(r.desconto_pct) ?? 0,
  }))
}

function diaSeguinte(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Título e texto do aviso ao barbeiro depois da conferência. */
export function textoDoAviso(m: Mudancas): { titulo: string; corpo: string } {
  const entrou = m.entrou.reduce((s, i) => s + i.quantidade, 0)
  const pontos = m.pontos > 0 ? ` +${m.pontos} pontos na campanha.` : m.pontos < 0 ? ` ${m.pontos} pontos na campanha.` : ''
  if (m.saiu.length === 0 && entrou > 0) {
    return { titulo: `🚀 ${NOME_TURBO}: +${entrou} ${entrou === 1 ? 'venda' : 'vendas'}`, corpo: `O relatório trouxe ${listaDeVendas(m.entrou)}.${pontos}` }
  }
  const saiu = m.saiu.reduce((s, i) => s + i.quantidade, 0)
  const partes: string[] = []
  if (entrou > 0) partes.push(`${entrou === 1 ? 'Entrou' : 'Entraram'} ${listaDeVendas(m.entrou)}.`)
  if (saiu > 0) partes.push(`${saiu === 1 ? 'Saiu' : 'Saíram'} ${listaDeVendas(m.saiu)}, que não ${saiu === 1 ? 'está' : 'estão'} no relatório do sistema.`)
  if (partes.length === 0) partes.push('Seus pontos acertaram com as vendas do relatório.')
  return { titulo: `🚀 ${NOME_TURBO}: conferido com o relatório`, corpo: `${partes.join(' ')}${pontos}` }
}

async function avisarBarbeiros(admin: Admin, tf: Tf, barbeariaId: string, eq: Equipe, lista: [string, Mudancas][]) {
  if (lista.length === 0) return
  try {
    const cfg = await configPush(admin)
    const aparelhos = cfg ? await aparelhosBm2(admin, barbeariaId) : new Map()
    const marco = Date.now()
    for (const [barbeiroId, m] of lista) {
      const b = eq.barbeiros.find((x) => x.id === barbeiroId)
      if (!b) continue
      const { titulo, corpo } = textoDoAviso(m)
      const destino = `barbeiro:${barbeiroId}`
      let no2 = false
      if (cfg) {
        no2 = await enviarUmaVez({
          admin, cfg, barbeariaId, destino, tipo: 'bm2-turbo', marco: `bm2-turbo:${marco}`,
          aparelhos: aparelhos.get(destino) ?? [],
          mensagem: { titulo, corpo, url: `/b2/${encodeURIComponent(b.link_codigo)}/vendas`, tag: `turbo-${marco}` },
        }).catch((e: unknown) => {
          console.error('[turbo] aviso 2.0:', e)
          return false
        })
      }
      // quem ainda não ligou os avisos do 2.0 recebe no app de vendas
      const colab = eq.colabDoBarbeiro.get(barbeiroId)
      const c = !no2 && colab ? eq.colabs.find((x) => x.id === colab) : null
      if (c) {
        await enviarTarefix(await inscricoesDoColaborador(c.id, tf), { titulo, corpo, url: `/tarefix/c/${c.token_acesso}`, tag: `turbo-${marco}` }, tf)
          .catch((e: unknown) => console.error('[turbo] aviso no app de vendas:', e))
      }
    }
  } catch (e) {
    console.error('[turbo] avisos:', e)
  }
}

// ── Tela do Turbo (dono) ────────────────────────────────────────────────────

export type LinhaMapa = { catalogoId: string; extra: string; natureza: string; servicoChave: string | null; manual: boolean }

export async function telaDoTurbo(barbeariaId: string, hojeIso: string): Promise<{
  ligacao: Ligacao | null
  temPlanoDeVendas: boolean
  servicos: ServicoCampanha[]
  linhas: LinhaMapa[]
  barbeiros: { nome: string; ligado: boolean }[]
}> {
  const admin = createAdminClient()
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  const campanha = await campanhaDoDia(barbeariaId, hojeIso, admin)
  const servicos = campanha?.servicos ?? []
  if (!lig) {
    const empresa = await empresaDoDono(admin, barbeariaId).catch(() => null)
    return { ligacao: null, temPlanoDeVendas: Boolean(empresa), servicos, linhas: [], barbeiros: [] }
  }
  const tf = createTarefixAdmin()
  const [catalogo, eq] = await Promise.all([catalogoDaEmpresa(lig.empresaId, tf), equipeDaLigacao(lig, admin, tf)])
  const ativos = catalogo.filter((c) => c.ativo && !soPontos(c))
  await mapaDoTurbo(lig, servicos, ativos, admin)
  const { data } = await admin.from('bm2_vendas_mapa').select('catalogo_id, servico_chave, manual').eq('barbearia_id', barbeariaId)
  const porCat = new Map(((data ?? []) as { catalogo_id: string; servico_chave: string | null; manual: boolean }[]).map((r) => [r.catalogo_id, r]))
  return {
    ligacao: lig,
    temPlanoDeVendas: true,
    servicos,
    linhas: ativos.map((c) => ({ catalogoId: c.id, extra: c.nome, natureza: String(c.natureza ?? 'servico'), servicoChave: porCat.get(c.id)?.servico_chave ?? null, manual: Boolean(porCat.get(c.id)?.manual) })),
    barbeiros: eq.barbeiros.map((b) => ({ nome: b.nome, ligado: eq.colabDoBarbeiro.has(b.id) })).sort((a, b) => a.nome.localeCompare(b.nome)),
  }
}

export async function trocarServicoDoExtra(barbeariaId: string, catalogoId: string, servicoChave: string | null): Promise<boolean> {
  const admin = createAdminClient()
  const { error } = await admin.from('bm2_vendas_mapa').upsert(
    { barbearia_id: barbeariaId, catalogo_id: catalogoId, servico_chave: servicoChave, manual: true, atualizado_em: new Date().toISOString() },
    { onConflict: 'barbearia_id,catalogo_id' },
  )
  return !error
}

// ── Pontos da campanha na tela de vendas ────────────────────────────────────

/** O barbeiro, a campanha de hoje e os serviços que não vêm das vendas (só pontos). */
async function campanhaSoPontos(empresaId: string, colaboradorId: string, hoje: string, admin: Admin, tf: Tf) {
  const lig = await ligacaoDaEmpresa(empresaId, admin)
  if (!lig?.ativo) return null
  const eq = await equipeDaLigacao(lig, admin, tf)
  const barbeiroId = eq.barbeiroDoColab.get(colaboradorId)
  if (!barbeiroId) return null
  const cache: CacheCampanha = new Map()
  const campanha = await campanhaDoDia(lig.barbeariaId, hoje, admin, cache)
  if (!campanha) return null
  const { data: c } = await admin.from('campanha').select('quem_lanca, bonus_assin_qtd, bonus_assin_valor').eq('id', campanha.id).maybeSingle()
  const cc = c as { quem_lanca?: string; bonus_assin_qtd?: number | null; bonus_assin_valor?: number | string | null } | null
  if (cc?.quem_lanca === 'dono') return null
  const meta = Number(cc?.bonus_assin_qtd) || 0
  const valor = Number(cc?.bonus_assin_valor) || 0
  const bonus = meta > 0 && valor > 0 ? { meta, valor } : null
  const catalogo = await catalogoDaEmpresa(lig.empresaId, tf)
  const mapa = await mapaDoTurbo(lig, campanha.servicos, catalogo, admin)
  const ligados = servicosLigados(campanha.servicos, mapa)
  const servicos = campanha.servicos.filter((s) => !ligados.has(s.id) && s.pontos > 0)
  const ciclo = cicloDeData(new Date(`${hoje}T12:00:00`), cache.fechamento ?? 1)
  return { lig, barbeiroId, campanha, servicos, ciclo, bonus }
}

/**
 * Os serviços da campanha que não têm preço (cliente novo, assinatura
 * vendida, marketing...): aparecem na tela de vendas do barbeiro valendo só
 * pontos. Só com o Turbo ligado e quando o barbeiro pode lançar.
 */
export async function pontosDaCampanhaDoColaborador(empresaId: string, colaboradorId: string, hoje: string): Promise<PontosCampanhaTela | null> {
  const admin = createAdminClient()
  const tf = createTarefixAdmin()
  const c = await campanhaSoPontos(empresaId, colaboradorId, hoje, admin, tf)
  if (!c || !c.servicos.length) return null
  const { data } = await admin.from('controle_diario').select('data, servico_id, quantidade')
    .eq('barbeiro_id', c.barbeiroId).eq('campanha_id', c.campanha.id).in('servico_id', c.servicos.map((s) => s.id))
  const linhas = (data ?? []) as { data: string; servico_id: string; quantidade: number }[]
  const servicos = c.servicos.map((s) => {
    const dele = linhas.filter((l) => l.servico_id === s.id)
    return {
      id: s.id, nome: s.nome, pontos: s.pontos,
      hoje: dele.filter((l) => l.data === hoje).reduce((t, l) => t + (Number(l.quantidade) || 0), 0),
      mes: dele.reduce((t, l) => t + (Number(l.quantidade) || 0), 0),
    }
  }).sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
  return { servicos, totalMes: servicos.reduce((t, s) => t + s.mes * s.pontos, 0), bonus: await bonusDeAssinaturas(admin, c) }
}

/**
 * Bônus da campanha por assinaturas (ex.: 10 no mês = R$ 200): conta os
 * serviços marcados "conta como assinatura" (ou com "assinatura" no nome).
 */
async function bonusDeAssinaturas(
  admin: Admin,
  c: { barbeiroId: string; campanha: { id: string }; bonus: { meta: number; valor: number } | null },
): Promise<PontosCampanhaTela['bonus']> {
  if (!c.bonus) return null
  const { data: s } = await admin.from('campanha_servicos').select('id, nome, conta_como_assinatura').eq('campanha_id', c.campanha.id)
  const lista = (s ?? []) as { id: string; nome: string; conta_como_assinatura: boolean | null }[]
  const marcados = lista.filter((x) => x.conta_como_assinatura === true)
  const ids = (marcados.length ? marcados : lista.filter((x) => /assinatura/i.test(x.nome))).map((x) => x.id)
  if (!ids.length) return null
  const { data } = await admin.from('controle_diario').select('quantidade').eq('barbeiro_id', c.barbeiroId).eq('campanha_id', c.campanha.id).in('servico_id', ids)
  const feitas = ((data ?? []) as { quantidade: number }[]).reduce((t, l) => t + (Number(l.quantidade) || 0), 0)
  return { ...c.bonus, feitas }
}

/** O contrário: o barbeiro (e o link dele) de um colaborador do app de vendas, com o Turbo ligado. */
export async function barbeiroDoVendedor(empresaId: string, colaboradorId: string): Promise<{ barbeariaId: string; barbeiroId: string | null; codigo: string | null } | null> {
  const admin = createAdminClient()
  const lig = await ligacaoDaEmpresa(empresaId, admin)
  if (!lig?.ativo) return null
  const eq = await equipeDaLigacao(lig, admin, createTarefixAdmin())
  const barbeiroId = eq.barbeiroDoColab.get(colaboradorId) ?? null
  const b = barbeiroId ? eq.barbeiros.find((x) => x.id === barbeiroId) : null
  return { barbeariaId: lig.barbeariaId, barbeiroId, codigo: b?.link_codigo ?? null }
}

/**
 * Todos os vendedores casados com um barbeiro do 2.0 (Turbo ligado): para os
 * avisos agendados (dicas de venda, fechamento) saírem pelo 2.0.
 */
export async function barbeirosDoTurbo(empresaId: string): Promise<{ barbeariaId: string; porColab: Map<string, { barbeiroId: string; codigo: string | null }> } | null> {
  const admin = createAdminClient()
  const lig = await ligacaoDaEmpresa(empresaId, admin)
  if (!lig?.ativo) return null
  const eq = await equipeDaLigacao(lig, admin, createTarefixAdmin())
  const porColab = new Map<string, { barbeiroId: string; codigo: string | null }>()
  for (const [colab, barbeiroId] of Array.from(eq.barbeiroDoColab.entries())) {
    const b = eq.barbeiros.find((x) => x.id === barbeiroId)
    porColab.set(colab, { barbeiroId, codigo: b?.link_codigo ?? null })
  }
  return { barbeariaId: lig.barbeariaId, porColab }
}

/**
 * O barbeiro do BarberMeta 2.0 no app de vendas: com o Turbo ligado, a
 * empresa e o colaborador casados com ele. Sem isso, null.
 */
export async function vendedorDoBarbeiro(barbeariaId: string, barbeiroId: string): Promise<{ empresaId: string; colaboradorId: string; nome: string } | null> {
  const admin = createAdminClient()
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo) return null
  const tf = createTarefixAdmin()
  const eq = await equipeDaLigacao(lig, admin, tf)
  const colab = eq.colabDoBarbeiro.get(barbeiroId)
  const c = colab ? eq.colabs.find((x) => x.id === colab) : null
  return c ? { empresaId: lig.empresaId, colaboradorId: c.id, nome: c.nome } : null
}

/** +1 ou −1 num serviço só de pontos, hoje (lançado pelo barbeiro). */
export async function somarPontoCampanha(empresaId: string, colaboradorId: string, servicoId: string, delta: 1 | -1, hoje: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const admin = createAdminClient()
  const tf = createTarefixAdmin()
  const c = await campanhaSoPontos(empresaId, colaboradorId, hoje, admin, tf)
  if (!c) return { ok: false, erro: 'A campanha de pontos não está aberta para você lançar.' }
  if (!c.servicos.some((s) => s.id === servicoId)) return { ok: false, erro: 'Este item não está na campanha deste mês.' }
  const { data: ex } = await admin.from('controle_diario').select('id, quantidade')
    .eq('barbeiro_id', c.barbeiroId).eq('data', hoje).eq('servico_id', servicoId).maybeSingle()
  const atual = Number((ex as { quantidade?: number } | null)?.quantidade ?? 0) || 0
  const nova = Math.max(0, Math.min(99, atual + delta))
  if (nova === atual) return delta < 0 ? { ok: false, erro: 'Hoje não tem nada lançado aqui para desfazer.' } : { ok: true }
  if (nova === 0) {
    const { error } = await admin.from('controle_diario').delete().eq('barbeiro_id', c.barbeiroId).eq('data', hoje).eq('servico_id', servicoId)
    if (error) return { ok: false, erro: 'Não consegui desfazer. Tente de novo.' }
  } else {
    const { error } = await admin.from('controle_diario').upsert({
      barbeiro_id: c.barbeiroId, campanha_id: c.campanha.id, data: hoje, servico_id: servicoId, quantidade: nova, lancado_por: 'barbeiro',
    }, { onConflict: 'barbeiro_id,data,servico_id' })
    if (error) return { ok: false, erro: 'Não consegui lançar. Tente de novo.' }
    // lançou o dia: o alerta de "não pontuou" some
    await admin.from('dias_sem_pontuacao').delete().eq('barbeiro_id', c.barbeiroId).eq('data', hoje)
  }
  return { ok: true }
}

/**
 * Os serviços extras da barbearia (catálogo do Turbo): diz se um serviço do
 * relatório é extra. null quando o Turbo não está ligado.
 */
export async function ehExtraDaBarbearia(barbeariaId: string): Promise<((item: string) => boolean) | null> {
  const lig = await ligacaoDaBarbearia(barbeariaId)
  if (!lig?.ativo) return null
  const catalogo = (await catalogoDaEmpresa(lig.empresaId, createTarefixAdmin()))
    .filter((c) => c.ativo && c.natureza !== 'produto')
  if (!catalogo.length) return null
  return (item: string) => Boolean(extraDoItem(item, 'servico', catalogo))
}

// ── Pontos só da campanha nas abas Hoje e Mês do Turbo ──────────────────────

export type PontosSoCampanha = {
  servicos: { id: string; nome: string; pontos: number }[]
  barbeiros: { colaboradorId: string; nome: string; itens: Record<string, number>; pontos: number }[]
}

/**
 * Marketing, cliente novo, assinatura vendida...: o que pontua na campanha e
 * não é venda. Fica no controle da campanha (não nas vendas), então as abas
 * de vendas mostram à parte, somado de `de` até `ate`. null sem o Turbo ligado.
 */
export async function pontosSoCampanhaDaEmpresa(empresaId: string, de: string, ate: string): Promise<PontosSoCampanha | null> {
  const admin = createAdminClient()
  const tf = createTarefixAdmin()
  const lig = await ligacaoDaEmpresa(empresaId, admin)
  if (!lig?.ativo) return null
  const cache: CacheCampanha = new Map()
  const campanha = await campanhaDoDia(lig.barbeariaId, ate, admin, cache)
  if (!campanha) return null
  const [eq, catalogo] = await Promise.all([equipeDaLigacao(lig, admin, tf), catalogoDaEmpresa(lig.empresaId, tf)])
  const mapa = await mapaDoTurbo(lig, campanha.servicos, catalogo, admin)
  const ligados = servicosLigados(campanha.servicos, mapa)
  const servicos = campanha.servicos.filter((s) => !ligados.has(s.id) && s.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
  const barbeiroIds = Array.from(eq.colabDoBarbeiro.keys())
  if (!servicos.length || !barbeiroIds.length) return null
  const { data } = await admin.from('controle_diario').select('barbeiro_id, servico_id, quantidade')
    .eq('campanha_id', campanha.id).in('servico_id', servicos.map((s) => s.id)).in('barbeiro_id', barbeiroIds)
    .gte('data', de).lte('data', ate)
  const pts = new Map(servicos.map((s) => [s.id, s.pontos]))
  const porBarbeiro = new Map<string, Record<string, number>>()
  for (const r of (data ?? []) as { barbeiro_id: string; servico_id: string; quantidade: number }[]) {
    const itens = porBarbeiro.get(r.barbeiro_id) ?? {}
    itens[r.servico_id] = (itens[r.servico_id] ?? 0) + (Number(r.quantidade) || 0)
    porBarbeiro.set(r.barbeiro_id, itens)
  }
  const barbeiros = eq.barbeiros
    .filter((b) => eq.colabDoBarbeiro.has(b.id))
    .map((b) => {
      const itens = porBarbeiro.get(b.id) ?? {}
      const pontos = Object.entries(itens).reduce((t, [id, q]) => t + q * (pts.get(id) ?? 0), 0)
      return { colaboradorId: eq.colabDoBarbeiro.get(b.id) as string, nome: String(b.nome ?? ''), itens, pontos }
    })
    .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))
  return { servicos: servicos.map((s) => ({ id: s.id, nome: s.nome, pontos: s.pontos })), barbeiros }
}
