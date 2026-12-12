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
 * o mesmo que o app de vendas já gravava (preço e comissão do catálogo).
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { cicloDeData } from '@/lib/ciclo'
import { valorDaVenda, type CatalogoValor } from '@/lib/tarefix/planoVendasRegras'
import { configPush } from '@/lib/push/config'
import { enviar as enviarTarefix, inscricoesDoColaborador } from '@/lib/tarefix/push'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'
import { casarPorNome } from './fase3Regras'
import { empresaDoDono } from './fase3'
import type { LinhaLida, TipoItem } from './arquivoReceita'
import { normalizar } from './arquivoPartes'
import {
  NOME_TURBO, chaveServico, extrasDasLinhas, faltaGravar, listaDeVendas, pontoDoDia, servicoDoExtra,
  type ExtraDoRelatorio, type ItemCatalogo, type ServicoCampanha,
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

async function campanhaDoDia(barbeariaId: string, data: string, admin: Admin, cache?: Map<string, Campanha | null>): Promise<Campanha | null> {
  const { data: b } = await admin.from('barbearias').select('dia_fechamento').eq('id', barbeariaId).maybeSingle()
  const ciclo = cicloDeData(new Date(`${data}T12:00:00`), (b as { dia_fechamento?: number | null } | null)?.dia_fechamento ?? 1)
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

type Catalogo = (ItemCatalogo & CatalogoValor & { ativo: boolean })[]

async function catalogoDaEmpresa(empresaId: string, tf: Tf): Promise<Catalogo> {
  const { data } = await tf.from('extrafix_catalogo').select('id, nome, natureza, preco, comissao_pct, comissao, incluso_clube, ativo, ordem').eq('empresa_id', empresaId).order('ordem')
  return (data ?? []) as Catalogo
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

/** Recalcula os pontos dos dias de um barbeiro (a partir do `desde`). */
async function recalcularDias(lig: Ligacao, barbeiroId: string, colaboradorId: string, datas: string[], admin: Admin, tf: Tf, catalogo?: Catalogo) {
  const cat = catalogo ?? await catalogoDaEmpresa(lig.empresaId, tf)
  const cache = new Map<string, Campanha | null>()
  for (const data of Array.from(new Set(datas)).sort()) {
    if (data < lig.desde) continue
    const campanha = await campanhaDoDia(lig.barbeariaId, data, admin, cache)
    if (!campanha) continue
    const mapa = await mapaDoTurbo(lig, campanha.servicos, cat, admin)
    await recalcularDia({ lig, admin, tf, barbeiroId, colaboradorId, data, campanha, mapa })
  }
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
      const extra = extras.find((e) => e.ativo) ?? extras[0]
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

export type ResumoExtras = { vendas: number; barbeiros: number; desde: string }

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
 * Na leitura do relatório: acha as vendas de extras de cada barbeiro e guarda
 * para gravar quando o dono salvar o lançamento. Devolve o resumo para a tela.
 */
export async function prepararExtrasDoRelatorio(
  barbeariaId: string,
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  hojeIso: string,
): Promise<ResumoExtras | null> {
  const admin = createAdminClient()
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo) return null
  const tf = createTarefixAdmin()
  let catalogo = (await catalogoDaEmpresa(lig.empresaId, tf)).filter((c) => c.ativo)
  const temProduto = linhas.some((l) => (l.tipo ?? tipos.get(normalizar(l.item))) === 'produto')
  if (temProduto) {
    const campanha = await campanhaDoDia(barbeariaId, hojeIso, admin)
    if (campanha?.servicos.some((s) => /produto/i.test(chaveServico(s.nome)))) catalogo = await garantirProdutoGenerico(tf, lig, catalogo)
  }
  const extras = extrasDasLinhas(linhas, tipos, equipe, catalogo, hojeIso, lig.desde)
  await admin.from('bm2_vendas_pendentes').upsert({ barbearia_id: barbeariaId, dados: { extras }, criado_em: new Date().toISOString() }, { onConflict: 'barbearia_id' })
  return { vendas: extras.reduce((s, e) => s + e.quantidade, 0), barbeiros: new Set(extras.map((e) => e.barbeiroId)).size, desde: lig.desde }
}

/** Validade da leitura guardada: o dono salva logo depois de ler. */
const VALIDADE_MS = 3 * 60 * 60 * 1000

/**
 * Ao salvar o lançamento: grava as vendas do relatório que ainda não existem
 * (o que o barbeiro já tocou não repete), refaz os pontos e avisa cada
 * barbeiro das vendas dele.
 */
export async function aplicarExtrasPendentes(barbeariaId: string): Promise<{ novas: number; barbeiros: number } | null> {
  const admin = createAdminClient()
  const { data: p } = await admin.from('bm2_vendas_pendentes').select('dados, criado_em').eq('barbearia_id', barbeariaId).maybeSingle()
  if (!p) return null
  await admin.from('bm2_vendas_pendentes').delete().eq('barbearia_id', barbeariaId)
  if (Date.now() - new Date((p as { criado_em: string }).criado_em).getTime() > VALIDADE_MS) return null
  const extras = (((p as { dados?: { extras?: ExtraDoRelatorio[] } }).dados?.extras) ?? []).filter((e) => e && e.quantidade > 0)
  if (extras.length === 0) return { novas: 0, barbeiros: 0 }
  const lig = await ligacaoDaBarbearia(barbeariaId, admin)
  if (!lig?.ativo) return null
  const tf = createTarefixAdmin()
  const [eq, catalogo] = await Promise.all([equipeDaLigacao(lig, admin, tf), catalogoDaEmpresa(lig.empresaId, tf)])
  const extraPor = new Map(catalogo.map((c) => [c.id, c]))
  const cache = new Map<string, Campanha | null>()

  type Novas = { itens: { nome: string; quantidade: number }[]; pontos: number; dias: Set<string> }
  const novasPor = new Map<string, Novas>()
  const registrosCache = new Map<string, Awaited<ReturnType<typeof registrosDoDia>>>()

  for (const e of extras) {
    if (e.data < lig.desde) continue
    const colab = eq.colabDoBarbeiro.get(e.barbeiroId)
    const extra = extraPor.get(e.catalogoId)
    if (!colab || !extra) continue
    const k = `${colab}|${e.data}`
    const regs = registrosCache.get(k) ?? await registrosDoDia(tf, colab, e.data)
    registrosCache.set(k, regs)
    const ja = regs.filter((r) => r.catalogo_id === e.catalogoId).length
    const falta = faltaGravar(e.quantidade, ja)
    const n: Novas = novasPor.get(e.barbeiroId) ?? { itens: [], pontos: 0, dias: new Set() }
    n.dias.add(e.data)
    novasPor.set(e.barbeiroId, n)
    if (falta === 0) continue
    const item = await itemDoPlano(tf, lig, colab, extra)
    if (!item) continue
    const linhas = Array.from({ length: falta }, (_, i) => {
      const v = valorDe(extra, item, e.valores[ja + i] ?? e.valores[0])
      return { empresa_id: lig.empresaId, colaborador_id: colab, item_id: item.id, data: e.data, preco: v.preco, comissao: v.comissao, assinante: false, desconto_pct: 0, pelo_dono: true, pelo_sistema: true }
    })
    const { error } = await tf.from('plano_vendas_registros').insert(linhas)
    if (error) {
      console.error('[turbo] vendas do relatório:', error)
      continue
    }
    registrosCache.delete(k)
    n.itens.push({ nome: extra.nome, quantidade: falta })
    const campanha = await campanhaDoDia(barbeariaId, e.data, admin, cache)
    if (campanha) {
      const mapa = await mapaDoTurbo(lig, campanha.servicos, catalogo, admin)
      const chave = mapa.get(extra.id)
      const s = chave ? campanha.servicos.find((x) => chaveServico(x.nome) === chave) : null
      if (s) n.pontos += s.pontos * falta
    }
  }

  for (const [barbeiroId, n] of Array.from(novasPor.entries())) {
    const colab = eq.colabDoBarbeiro.get(barbeiroId)
    if (colab) await recalcularDias(lig, barbeiroId, colab, Array.from(n.dias), admin, tf, catalogo)
  }

  const comNovas = Array.from(novasPor.entries()).filter(([, n]) => n.itens.length > 0)
  await avisarBarbeiros(admin, tf, barbeariaId, eq, comNovas)
  return { novas: comNovas.reduce((s, [, n]) => s + n.itens.reduce((t, i) => t + i.quantidade, 0), 0), barbeiros: comNovas.length }
}

async function avisarBarbeiros(admin: Admin, tf: Tf, barbeariaId: string, eq: Equipe, lista: [string, { itens: { nome: string; quantidade: number }[]; pontos: number }][]) {
  if (lista.length === 0) return
  try {
    const cfg = await configPush(admin)
    const aparelhos = cfg ? await aparelhosBm2(admin, barbeariaId) : new Map()
    const marco = Date.now()
    for (const [barbeiroId, n] of lista) {
      const b = eq.barbeiros.find((x) => x.id === barbeiroId)
      if (!b) continue
      const total = n.itens.reduce((s, i) => s + i.quantidade, 0)
      const titulo = `🚀 ${NOME_TURBO}: +${total} ${total === 1 ? 'venda' : 'vendas'}`
      const corpo = `O relatório trouxe ${listaDeVendas(n.itens)}.${n.pontos > 0 ? ` +${n.pontos} pontos na campanha.` : ''}`
      const destino = `barbeiro:${barbeiroId}`
      if (cfg) {
        await enviarUmaVez({
          admin, cfg, barbeariaId, destino, tipo: 'bm2-turbo', marco: `bm2-turbo:${marco}`,
          aparelhos: aparelhos.get(destino) ?? [],
          mensagem: { titulo, corpo, url: `/b2/${encodeURIComponent(b.link_codigo)}/lancar`, tag: `turbo-${marco}` },
        }).catch((e: unknown) => console.error('[turbo] aviso 2.0:', e))
      }
      const colab = eq.colabDoBarbeiro.get(barbeiroId)
      const c = colab ? eq.colabs.find((x) => x.id === colab) : null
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
  const ativos = catalogo.filter((c) => c.ativo)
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
