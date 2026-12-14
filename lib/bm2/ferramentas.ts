/**
 * BARBERMETA 2.0 · ferramentas do barbeiro (/b2/[codigo]/...).
 *
 * As mesmas fontes e regras do /b de sempre (lançar o dia, conferência,
 * regras, feedbacks, recados e Brindoleta), no visual 2.0. O link é o segredo:
 * toda leitura é com o cliente de serviço e SEMPRE filtrada pelo barbeiro do
 * link, então nada de colega sai daqui. As gravações usam as mesmas ações do
 * /b (app/b/[codigo]/actions.ts e conduta-actions.ts).
 */
import { cicloAtual, hojeBrasil, type Ciclo } from '@/lib/ciclo'
import { dataLocalStr } from '@/lib/utils'
import { garantirCampanhaCicloAtual } from '@/lib/campanha'
import { calendarioDoPeriodo } from '@/lib/operacao/calendario'
import { lerExcecoesCalendario } from '@/lib/operacao/excecoes'
import { gerarRelatorioPontosBarbeiro, type RelatorioPontosBarbeiro } from '@/lib/relatorioPontos'
import { buscarResumoBrindoletaBarbeiro, type ResumoBrindoletaBarbeiro } from '@/lib/brindoleta/resumoBarbeiro'
import { pegarRegrasGerais } from '@/lib/regras'
import { barbeariaTemBm2 } from './acesso'
import type { CampanhaServico, MetaIndividual } from '@/types/database'
import { servicosDoTurboHoje } from './turboServidor'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface BaseBarbeiro {
  eu: { id: string; nome: string; foto: string | null; codigo: string; recepcao: boolean; barbeariaId: string }
  barbearia: {
    id: string
    nome: string
    diaFechamento: number
    comportamento: boolean
    regrasGerais: string[] | null
    diasTrabalhados: { dia: string; ativo: boolean }[] | null
  }
  ciclo: Ciclo
  mes: number
  ano: number
  hojeIso: string
}

export type ResultadoBase =
  | { tipo: 'ok'; base: BaseBarbeiro }
  | { tipo: 'nao_existe' }
  | { tipo: 'sem_bm2'; codigo: string }

export async function carregarBaseBarbeiro(db: Db, codigo: string): Promise<ResultadoBase> {
  const { data: eu } = await db
    .from('barbeiros')
    .select('id, nome, foto_url, link_codigo, tipo, barbearia_id')
    .eq('link_codigo', codigo)
    .eq('ativo', true)
    .maybeSingle()
  if (!eu) return { tipo: 'nao_existe' }
  if (!(await barbeariaTemBm2(db, eu.barbearia_id))) return { tipo: 'sem_bm2', codigo }
  const { data: b } = await db
    .from('barbearias')
    .select('id, nome, dia_fechamento, comportamento_ativo, regras_gerais, dias_trabalhados')
    .eq('id', eu.barbearia_id)
    .maybeSingle()
  if (!b) return { tipo: 'nao_existe' }
  const hoje = hojeBrasil()
  const diaFechamento = b.dia_fechamento ?? 1
  const ciclo = cicloAtual(diaFechamento, hoje)
  return {
    tipo: 'ok',
    base: {
      eu: { id: eu.id, nome: eu.nome, foto: eu.foto_url ?? null, codigo: eu.link_codigo, recepcao: eu.tipo === 'recepcionista', barbeariaId: eu.barbearia_id },
      barbearia: {
        id: b.id,
        nome: b.nome,
        diaFechamento,
        comportamento: b.comportamento_ativo === true,
        regrasGerais: b.regras_gerais ?? null,
        diasTrabalhados: b.dias_trabalhados ?? null,
      },
      ciclo,
      mes: ciclo.mesRef,
      ano: ciclo.anoRef,
      hojeIso: dataLocalStr(hoje),
    },
  }
}

/** O que o menu de baixo precisa saber (quais abas aparecem e os avisos). */
export interface MenuBarbeiro {
  lancar: boolean
  /** Turbo de Vendas ligado: o barbeiro vende com um toque (/vendas) e não precisa lançar o dia */
  vender: boolean
  pontos: boolean
  recados: boolean
  naoVistos: number
  feedbacks: number
  brindoleta: boolean
}

async function lerCampanha(db: Db, base: BaseBarbeiro) {
  const [{ data: modoRaw }, { data: camp }] = await Promise.all([
    db.from('modo_mes').select('modo').eq('barbearia_id', base.barbearia.id).eq('mes', base.mes).eq('ano', base.ano).maybeSingle(),
    db.from('campanha').select('id, ativo, quem_lanca, min_pontos, min_pontos_recep, regras_personalizadas')
      .eq('barbearia_id', base.barbearia.id).eq('mes', base.mes).eq('ano', base.ano).maybeSingle(),
  ])
  const modo = (modoRaw?.modo as string | undefined) ?? 'metas'
  const pontos = modo === 'pontos' || modo === 'ambos'
  const ativa = camp && camp.ativo !== false ? camp as {
    id: string; quem_lanca: string | null; min_pontos: number; min_pontos_recep: number; regras_personalizadas: string | null
  } : null
  return { pontos, campanha: ativa, quemLancaDono: ativa?.quem_lanca === 'dono' }
}

/** Turbo de Vendas ligado na barbearia (vendas viram pontos sozinhas). */
export async function turboLigado(db: Db, barbeariaId: string): Promise<boolean> {
  const { data } = await db.from('bm2_vendas_ligacao').select('ativo').eq('barbearia_id', barbeariaId).eq('ativo', true).maybeSingle()
  return Boolean((data as { ativo?: boolean } | null)?.ativo)
}

export async function carregarMenuBarbeiro(db: Db, base: BaseBarbeiro): Promise<MenuBarbeiro> {
  const { pontos, quemLancaDono } = await lerCampanha(db, base)
  const [fb, oc, msg, brind, lig] = await Promise.all([
    db.from('feedbacks_cliente').select('id', { count: 'exact', head: true }).eq('barbeiro_id', base.eu.id).eq('arquivado', false),
    base.barbearia.comportamento
      ? db.from('ocorrencias_conduta').select('id', { count: 'exact', head: true }).eq('barbeiro_id', base.eu.id)
        .is('ciente_em', null).gte('data', base.ciclo.inicioIso).lte('data', base.ciclo.fimIso)
      : Promise.resolve({ count: 0 }),
    base.barbearia.comportamento
      ? db.from('mensagens_conduta').select('id', { count: 'exact', head: true }).eq('barbeiro_id', base.eu.id)
        .eq('autor', 'dono').is('lida_em', null)
      : Promise.resolve({ count: 0 }),
    buscarResumoBrindoletaBarbeiro(db, base.eu.codigo).catch(() => null),
    base.eu.recepcao
      ? Promise.resolve({ data: null })
      : db.from('bm2_vendas_ligacao').select('ativo').eq('barbearia_id', base.barbearia.id).eq('ativo', true).maybeSingle(),
  ])
  // Turbo ligado: as vendas viram pontos sozinhas e o relatório do sistema
  // confere tudo. O barbeiro só acompanha: sem lançar e sem recados.
  const vender = Boolean((lig as { data: { ativo?: boolean } | null } | null)?.data?.ativo)
  return {
    pontos,
    lancar: pontos && !quemLancaDono && !vender,
    vender,
    recados: base.barbearia.comportamento && !vender,
    naoVistos: (oc?.count ?? 0) + (msg?.count ?? 0),
    feedbacks: fb?.count ?? 0,
    brindoleta: !!brind,
  }
}

// ── Lançar o dia ─────────────────────────────────────────────────────────────

export interface ServicoLancar { id: string; emoji: string; nome: string; pontos: number }

export interface DadosLancar {
  pontos: boolean
  bloqueadoDono: boolean
  campanha: { servicos: ServicoLancar[]; minPontos: number } | null
  hojeIso: string
  controleHoje: Record<string, number>
  /** Pontos por dia do ciclo, do mais novo ao mais antigo. */
  dias: { data: string; pontos: number }[]
  pontosMes: number
  diasEmAberto: string[]
  diasMarcados: string[]
  /** Serviços da campanha que vêm do Turbo de Vendas (a venda tocada já pontua). */
  turbo: string[]
}

/** Pontos de cada serviço de TODAS as campanhas da barbearia (um lançamento antigo pode apontar para a campanha de outro mês). */
async function controlesDoCiclo(db: Db, base: BaseBarbeiro) {
  const { data: todas } = await db.from('campanha').select('id').eq('barbearia_id', base.barbearia.id)
  const ids = ((todas ?? []) as { id: string }[]).map((c) => c.id)
  if (ids.length === 0) return { controles: [] as { data: string; servico_id: string; quantidade: number }[], pontosPorServico: new Map<string, number>() }
  const [{ data: serv }, { data: ctrl }] = await Promise.all([
    db.from('campanha_servicos').select('id, pontos').in('campanha_id', ids),
    db.from('controle_diario').select('data, servico_id, quantidade')
      .eq('barbeiro_id', base.eu.id).in('campanha_id', ids)
      .gte('data', base.ciclo.inicioIso).lte('data', base.ciclo.fimIso),
  ])
  const pontosPorServico = new Map<string, number>()
  for (const s of (serv ?? []) as { id: string; pontos: number }[]) pontosPorServico.set(s.id, Number(s.pontos) || 0)
  return { controles: (ctrl ?? []) as { data: string; servico_id: string; quantidade: number }[], pontosPorServico }
}

export function pontosPorDia(
  controles: { data: string; servico_id: string; quantidade: number }[],
  pontosPorServico: Map<string, number>,
): { data: string; pontos: number }[] {
  const mapa = new Map<string, number>()
  for (const c of controles) {
    mapa.set(c.data, (mapa.get(c.data) ?? 0) + (Number(c.quantidade) || 0) * (pontosPorServico.get(c.servico_id) ?? 0))
  }
  return Array.from(mapa.entries()).map(([data, pontos]) => ({ data, pontos })).sort((a, b) => b.data.localeCompare(a.data))
}

/** Dias de trabalho do ciclo, até ontem, sem lançamento e sem "não pontuei". */
export function diasAbertos(abertosNoCalendario: string[], lancados: Set<string>, marcados: Set<string>, hojeIso: string): string[] {
  return abertosNoCalendario.filter((d) => d < hojeIso && !lancados.has(d) && !marcados.has(d)).sort()
}

export async function carregarLancar(db: Db, base: BaseBarbeiro): Promise<DadosLancar> {
  // Como o /b: se o ciclo novo ainda não tem campanha, copia a do anterior.
  await garantirCampanhaCicloAtual(db, base.barbearia.id, base.mes, base.ano).catch(() => undefined)
  const { pontos, campanha, quemLancaDono } = await lerCampanha(db, base)
  const vazio: DadosLancar = {
    pontos, bloqueadoDono: quemLancaDono, campanha: null, hojeIso: base.hojeIso,
    controleHoje: {}, dias: [], pontosMes: 0, diasEmAberto: [], diasMarcados: [], turbo: [],
  }
  if (!pontos || !campanha) return vazio

  const [{ data: servRaw }, { controles, pontosPorServico }, { data: marcRaw }, excecoes, turbo] = await Promise.all([
    db.from('campanha_servicos').select('id, emoji, nome, pontos, created_at').eq('campanha_id', campanha.id).order('created_at'),
    controlesDoCiclo(db, base),
    db.from('dias_sem_pontuacao').select('data').eq('barbeiro_id', base.eu.id)
      .gte('data', base.ciclo.inicioIso).lte('data', base.ciclo.fimIso),
    lerExcecoesCalendario(db, base.barbearia.id),
    servicosDoTurboHoje(base.barbearia.id, base.eu.id, base.hojeIso),
  ])
  const servicos = ((servRaw ?? []) as CampanhaServico[]).map((s) => ({ id: s.id, emoji: s.emoji, nome: s.nome, pontos: Number(s.pontos) || 0 }))
  const controleHoje: Record<string, number> = {}
  for (const c of controles) if (c.data === base.hojeIso) controleHoje[c.servico_id] = (controleHoje[c.servico_id] ?? 0) + c.quantidade
  const dias = pontosPorDia(controles, pontosPorServico)
  const marcados = new Set(((marcRaw ?? []) as { data: string }[]).map((r) => r.data))
  const abertosCal = calendarioDoPeriodo(base.ciclo.inicioIso, base.ciclo.fimIso, {
    diasTrabalhados: base.barbearia.diasTrabalhados,
    ...excecoes,
  }).filter((d) => d.aberto).map((d) => d.data)
  const lancados = new Set(controles.map((c) => c.data))

  return {
    pontos,
    bloqueadoDono: quemLancaDono,
    campanha: { servicos, minPontos: base.eu.recepcao ? campanha.min_pontos_recep : campanha.min_pontos },
    hojeIso: base.hojeIso,
    controleHoje,
    dias,
    pontosMes: dias.reduce((s, d) => s + d.pontos, 0),
    diasEmAberto: quemLancaDono ? [] : diasAbertos(abertosCal, lancados, marcados, base.hojeIso),
    diasMarcados: quemLancaDono ? [] : Array.from(marcados).sort(),
    turbo,
  }
}

// ── Conferência ─────────────────────────────────────────────────────────────

export interface DadosConferencia {
  pontos: boolean
  relatorio: RelatorioPontosBarbeiro
  dias: { data: string; pontos: number }[]
}

export async function carregarConferencia(db: Db, base: BaseBarbeiro): Promise<DadosConferencia> {
  const { pontos } = await lerCampanha(db, base)
  if (!pontos) return { pontos, relatorio: { atividades: [], total: 0, totalLancamentos: 0 }, dias: [] }
  const [relatorio, { controles, pontosPorServico }] = await Promise.all([
    gerarRelatorioPontosBarbeiro(db, base.barbearia.id, base.eu.id, base.ciclo.inicioIso, base.ciclo.fimIso),
    controlesDoCiclo(db, base),
  ])
  return { pontos, relatorio, dias: pontosPorDia(controles, pontosPorServico) }
}

// ── Regras ──────────────────────────────────────────────────────────────────

export interface DadosRegras {
  gerais: readonly string[]
  combinados: string | null
  pontos: {
    minimo: number
    servicos: ServicoLancar[]
    premios: { posicao: number; valor: number }[]
    quemLancaDono: boolean
  } | null
  faixas: { nome: 'Bronze' | 'Prata' | 'Ouro'; alvo: number; premio: string | null }[]
}

export async function carregarRegras(db: Db, base: BaseBarbeiro): Promise<DadosRegras> {
  const { pontos, campanha, quemLancaDono } = await lerCampanha(db, base)
  const { data: meta } = await db.from('metas').select('id')
    .eq('barbearia_id', base.barbearia.id).eq('mes', base.mes).eq('ano', base.ano).maybeSingle()
  const [{ data: mi }, servRes, premRes] = await Promise.all([
    meta ? db.from('metas_individuais').select('*').eq('meta_id', meta.id).eq('barbeiro_id', base.eu.id).maybeSingle() : Promise.resolve({ data: null }),
    pontos && campanha ? db.from('campanha_servicos').select('id, emoji, nome, pontos, created_at').eq('campanha_id', campanha.id).order('created_at') : Promise.resolve({ data: [] }),
    pontos && campanha ? db.from('campanha_premios').select('posicao, valor').eq('campanha_id', campanha.id).order('posicao') : Promise.resolve({ data: [] }),
  ])
  const m = mi as MetaIndividual | null
  const faixas: DadosRegras['faixas'] = []
  if (m) {
    if (Number(m.bronze_comm) > 0) faixas.push({ nome: 'Bronze', alvo: Number(m.bronze_comm), premio: m.bronze_premio ?? null })
    if (Number(m.prata_comm) > 0) faixas.push({ nome: 'Prata', alvo: Number(m.prata_comm), premio: m.prata_premio ?? null })
    if (Number(m.ouro_comm) > 0) faixas.push({ nome: 'Ouro', alvo: Number(m.ouro_comm), premio: m.ouro_premio ?? null })
  }
  return {
    gerais: pegarRegrasGerais(base.barbearia.regrasGerais),
    combinados: campanha?.regras_personalizadas?.trim() || null,
    pontos: pontos && campanha ? {
      minimo: base.eu.recepcao ? campanha.min_pontos_recep : campanha.min_pontos,
      servicos: ((servRes.data ?? []) as CampanhaServico[]).map((s) => ({ id: s.id, emoji: s.emoji, nome: s.nome, pontos: Number(s.pontos) || 0 })),
      premios: ((premRes.data ?? []) as { posicao: number; valor: number }[])
        .map((p) => ({ posicao: p.posicao, valor: Number(p.valor) || 0 }))
        .filter((p) => p.valor > 0),
      quemLancaDono,
    } : null,
    faixas,
  }
}

// ── Feedbacks ───────────────────────────────────────────────────────────────

export interface FeedbackBarbeiro {
  id: string
  estrelas: number
  comentario: string | null
  cliente: string | null
  criadoEm: string
  brinde: { nome: string; codigo: string | null; usado: boolean } | null
}

export interface DadosFeedbacks {
  lista: FeedbackBarbeiro[]
  media: number | null
  total: number
  porEstrela: number[]
  noCiclo: number
}

export function resumoFeedbacks(lista: FeedbackBarbeiro[], inicioCicloIso: string): Omit<DadosFeedbacks, 'lista'> {
  const porEstrela = [0, 0, 0, 0, 0]
  let soma = 0
  for (const f of lista) {
    const e = Math.min(5, Math.max(1, Math.round(f.estrelas)))
    porEstrela[e - 1] += 1
    soma += e
  }
  return {
    total: lista.length,
    media: lista.length ? Math.round((soma / lista.length) * 10) / 10 : null,
    porEstrela,
    noCiclo: lista.filter((f) => f.criadoEm.slice(0, 10) >= inicioCicloIso).length,
  }
}

export async function carregarFeedbacks(db: Db, base: BaseBarbeiro): Promise<DadosFeedbacks> {
  const { data } = await db
    .from('feedbacks_cliente')
    .select('id, estrelas, comentario, nome_cliente, created_at, codigo_resgate, brinde_usado, brindes(nome)')
    .eq('barbeiro_id', base.eu.id)
    .eq('arquivado', false)
    .order('created_at', { ascending: false })
    .limit(100)
  const lista: FeedbackBarbeiro[] = ((data ?? []) as Array<{
    id: string; estrelas: number; comentario: string | null; nome_cliente: string | null; created_at: string
    codigo_resgate: string | null; brinde_usado: boolean; brindes: { nome: string } | null
  }>).map((f) => ({
    id: f.id,
    estrelas: Number(f.estrelas) || 0,
    comentario: f.comentario,
    cliente: f.nome_cliente,
    criadoEm: f.created_at,
    brinde: f.brindes ? { nome: f.brindes.nome, codigo: f.codigo_resgate, usado: !!f.brinde_usado } : null,
  }))
  return { lista, ...resumoFeedbacks(lista, base.ciclo.inicioIso) }
}

// ── Recados (acompanhamento) ────────────────────────────────────────────────

export interface DadosRecados {
  ativo: boolean
  ocorrencias: { id: string; descricao: string | null; valor: number; observacao: string | null; data: string; cienteEm: string | null }[]
  saldo: number
  mensagens: { id: string; threadId: string; autor: 'barbeiro' | 'dono'; anonima: boolean; corpo: string; lidaEm: string | null; criadaEm: string }[]
}

export async function carregarRecados(db: Db, base: BaseBarbeiro): Promise<DadosRecados> {
  if (!base.barbearia.comportamento) return { ativo: false, ocorrencias: [], saldo: 0, mensagens: [] }
  const [{ data: oc }, { data: msg }] = await Promise.all([
    db.from('ocorrencias_conduta').select('id, descricao, valor, observacao, data, ciente_em')
      .eq('barbeiro_id', base.eu.id).gte('data', base.ciclo.inicioIso).lte('data', base.ciclo.fimIso)
      .order('data', { ascending: false }).order('created_at', { ascending: false }),
    db.from('mensagens_conduta').select('id, thread_id, autor, anonima, corpo, lida_em, created_at')
      .eq('barbeiro_id', base.eu.id).order('created_at', { ascending: true }),
  ])
  const ocorrencias = ((oc ?? []) as Array<{ id: string; descricao: string | null; valor: number; observacao: string | null; data: string; ciente_em: string | null }>)
    .map((o) => ({ id: o.id, descricao: o.descricao, valor: Number(o.valor) || 0, observacao: o.observacao, data: o.data, cienteEm: o.ciente_em }))
  return {
    ativo: true,
    ocorrencias,
    saldo: ocorrencias.reduce((s, o) => s + o.valor, 0),
    mensagens: ((msg ?? []) as Array<{ id: string; thread_id: string; autor: 'barbeiro' | 'dono'; anonima: boolean; corpo: string; lida_em: string | null; created_at: string }>)
      .map((m) => ({ id: m.id, threadId: m.thread_id, autor: m.autor, anonima: m.anonima, corpo: m.corpo, lidaEm: m.lida_em, criadaEm: m.created_at })),
  }
}

// ── Brindoleta ──────────────────────────────────────────────────────────────

export async function carregarBrindoleta(db: Db, base: BaseBarbeiro): Promise<ResumoBrindoletaBarbeiro | null> {
  return buscarResumoBrindoletaBarbeiro(db, base.eu.codigo).catch(() => null)
}
