/**
 * CENTRAL DE VENDAS · regras puras (sem banco, sem import de servidor).
 *
 * Junta num formato só:
 *   - o checkout próprio (tarefix.vendas: Tarefix, Extrafix, BarberMeta, Plus,
 *     unidades, combos e os produtos avulsos);
 *   - a Hotmart (histórico importado da planilha + o que o webhook grava);
 *   - o que o admin registra à mão (consultoria, mentoria, venda no Pix direto).
 *
 * E faz as contas do painel /admin/vendas: período (no horário de Brasília),
 * comparação com o período anterior, por produto, por canal e a série do
 * gráfico. O servidor e os testes usam as mesmas funções.
 */

export type Canal = 'checkout' | 'hotmart' | 'manual'
export type StatusVenda = 'pago' | 'pendente' | 'reembolsado' | 'cancelado' | 'teste'

export const CANAIS: Canal[] = ['checkout', 'hotmart', 'manual']
export const NOME_CANAL: Record<Canal, string> = {
  checkout: 'Checkout próprio',
  hotmart: 'Hotmart',
  manual: 'Registrada à mão',
}
export const NOME_STATUS: Record<StatusVenda, string> = {
  pago: 'Paga',
  pendente: 'Aguardando pagamento',
  reembolsado: 'Reembolsada',
  cancelado: 'Cancelada',
  teste: 'Teste',
}

export interface VendaCentral {
  /** 'c:<id>' = checkout próprio · 'e:<id>' = Hotmart ou registrada à mão */
  id: string
  canal: Canal
  produto: string
  cliente: string
  email: string | null
  whatsapp: string | null
  valorCentavos: number
  /** checkout próprio: o preço do pedido (o valor pago pode ter os juros do parcelado) */
  pedidoCentavos: number | null
  /** o que sobrou depois das taxas, quando se sabe (Hotmart) */
  liquidoCentavos: number | null
  status: StatusVenda
  forma: string | null
  /** ISO: quando foi paga (ou criada, se ainda não foi) */
  data: string
  observacao: string | null
  /** código do link curto que trouxe a venda (aba Links) */
  link?: string | null
  /** checkout próprio: a origem do pedido (?o= ou a campanha) */
  origem?: string | null
}

// ── Checkout próprio ────────────────────────────────────────────────────────

export interface LinhaCheckout {
  id: string
  produto: string
  status: string
  empresa: string | null
  nome: string | null
  email: string | null
  whatsapp: string | null
  valor_centavos: number | null
  pago_centavos: number | null
  pago_em: string | null
  comprado_em: string | null
  criado_em: string
  pago_metodo: string | null
  pago_parcelas: number | null
  forma_pagamento: string | null
  simulado: boolean | null
  detalhes: unknown
  origem?: string | null
  link?: string | null
}

const NOME_ITEM: Record<string, string> = {
  barbermeta: 'BarberMeta',
  tarefix: 'Tarefix',
  extrafix: 'Extrafix',
  brindoleta: 'Brindoleta',
}

const NOME_PRODUTO_CHECKOUT: Record<string, string> = {
  tarefix: 'Tarefix',
  extrafix: 'Extrafix',
  barbermeta: 'BarberMeta',
  plus: 'BarberMeta Plus',
  unidade: 'Unidade extra (Tarefix)',
  'unidade-bm': 'Unidade extra (BarberMeta)',
  combo: 'Combo de apps',
  avulso: 'Produto avulso',
}

function juntarNomes(nomes: string[]): string {
  return nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

export function nomeDoProdutoCheckout(produto: string, detalhes: unknown): string {
  const d = (detalhes && typeof detalhes === 'object' ? detalhes : {}) as Record<string, unknown>
  if (produto === 'combo' && Array.isArray(d.itens)) {
    const nomes = (d.itens as unknown[]).map((i) => NOME_ITEM[String(i)]).filter(Boolean)
    if (nomes.length === 1) return nomes[0]
    if (nomes.length > 1) return `Combo ${juntarNomes(nomes)}`
  }
  if (produto === 'avulso' && typeof d.nome === 'string' && d.nome.trim()) return d.nome.trim()
  return NOME_PRODUTO_CHECKOUT[produto] ?? produto
}

/** "pix" → Pix · "credit_card" + 3 → Cartão 3x (o mesmo rótulo do checkout). */
export function rotuloForma(metodo: string | null | undefined, parcelas?: number | null): string | null {
  if (!metodo) return null
  if (/^pix/i.test(metodo)) return 'Pix'
  if (/card|cartao|cartão|credit/i.test(metodo)) return parcelas && parcelas > 1 ? `Cartão ${parcelas}x` : 'Cartão'
  return metodo
}

export function statusDoCheckout(status: string, pagoEm: string | null): StatusVenda {
  if (status === 'liberada') return 'pago'
  if (status === 'reembolsada') return 'reembolsado'
  if (status === 'recusada') return 'cancelado'
  return pagoEm ? 'pago' : 'pendente'
}

/** Venda do checkout próprio no formato da central. Simulação (teste do admin) fica fora. */
export function daVendaCheckout(v: LinhaCheckout): VendaCentral | null {
  if (v.simulado) return null
  return {
    id: `c:${v.id}`,
    canal: 'checkout',
    produto: nomeDoProdutoCheckout(v.produto, v.detalhes),
    cliente: (v.empresa || v.nome || '').trim(),
    email: v.email || null,
    whatsapp: v.whatsapp || null,
    valorCentavos: Math.max(0, v.pago_centavos ?? v.valor_centavos ?? 0),
    pedidoCentavos: v.valor_centavos ?? null,
    liquidoCentavos: null,
    status: statusDoCheckout(v.status, v.pago_em),
    forma: rotuloForma(v.pago_metodo, v.pago_parcelas) ?? rotuloForma(v.forma_pagamento),
    data: v.pago_em ?? v.comprado_em ?? v.criado_em,
    observacao: null,
    link: v.link ?? null,
    origem: v.origem ?? null,
  }
}

// ── Hotmart e registradas à mão ─────────────────────────────────────────────

export interface LinhaExterna {
  id: string
  origem: string
  produto: string
  cliente: string | null
  email: string | null
  whatsapp: string | null
  valor_centavos: number
  liquido_centavos: number | null
  status: string
  forma: string | null
  data: string
  observacao: string | null
  link?: string | null
}

const STATUS_VALIDOS: StatusVenda[] = ['pago', 'pendente', 'reembolsado', 'cancelado', 'teste']

export function daVendaExterna(v: LinhaExterna): VendaCentral {
  const status = (STATUS_VALIDOS as string[]).includes(v.status) ? (v.status as StatusVenda) : 'pendente'
  return {
    id: `e:${v.id}`,
    canal: v.origem === 'hotmart' ? 'hotmart' : 'manual',
    produto: v.produto,
    cliente: (v.cliente ?? '').trim(),
    email: v.email || null,
    whatsapp: v.whatsapp || null,
    valorCentavos: Math.max(0, v.valor_centavos ?? 0),
    pedidoCentavos: null,
    liquidoCentavos: v.liquido_centavos ?? null,
    status,
    forma: v.forma || null,
    data: v.data,
    observacao: v.observacao || null,
    link: v.link ?? null,
  }
}

// ── Datas no horário de Brasília (UTC-3, sem horário de verão desde 2019) ───

const FUSO_MS = 3 * 3600_000
const DIA_MS = 86_400_000

/** "2026-12-07" no horário de Brasília. */
export function diaSP(d: Date): string {
  return new Date(d.getTime() - FUSO_MS).toISOString().slice(0, 10)
}

/** Meia-noite (Brasília) do dia "AAAA-MM-DD". */
export function meiaNoiteSP(dia: string): Date {
  return new Date(`${dia}T00:00:00-03:00`)
}

export function somarDias(dia: string, n: number): string {
  return diaSP(new Date(meiaNoiteSP(dia).getTime() + n * DIA_MS + 12 * 3600_000))
}

function primeiroDoMes(dia: string, deslocarMeses = 0): string {
  const [a, m] = dia.split('-').map(Number)
  const total = a * 12 + (m - 1) + deslocarMeses
  const ano = Math.floor(total / 12)
  const mes = (total % 12) + 1
  return `${ano}-${String(mes).padStart(2, '0')}-01`
}

const DIA_VALIDO = /^\d{4}-\d{2}-\d{2}$/
export function diaValido(v: string | null | undefined): v is string {
  if (!v || !DIA_VALIDO.test(v)) return false
  const d = meiaNoiteSP(v)
  return !isNaN(d.getTime()) && diaSP(d) === v
}

export function dataCurtaSP(dia: string): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export function mesCurto(chave: string): string {
  const [a, m] = chave.split('-')
  return `${MESES[Number(m) - 1]}/${a.slice(2)}`
}

// ── Períodos ────────────────────────────────────────────────────────────────

export type Periodo = 'hoje' | 'ontem' | '7d' | '30d' | 'mes' | 'mes-passado' | 'ano' | '12m' | 'tudo' | 'personalizado'

export const PERIODOS: { id: Exclude<Periodo, 'personalizado'>; rotulo: string }[] = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: 'ontem', rotulo: 'Ontem' },
  { id: '7d', rotulo: '7 dias' },
  { id: '30d', rotulo: '30 dias' },
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'mes-passado', rotulo: 'Mês passado' },
  { id: 'ano', rotulo: 'Este ano' },
  { id: '12m', rotulo: '12 meses' },
  { id: 'tudo', rotulo: 'Tudo' },
]

export function ehPeriodo(v: unknown): v is Periodo {
  return v === 'personalizado' || PERIODOS.some((p) => p.id === v)
}

export interface Intervalo {
  periodo: Periodo
  /** null = desde a primeira venda */
  inicio: Date | null
  /** exclusivo */
  fim: Date
  /** dias "AAAA-MM-DD" (fim inclusivo), para o formulário de datas */
  de: string | null
  ate: string
  rotulo: string
  /** a mesma fatia do período anterior (até o mesmo ponto, se o atual ainda corre) */
  anterior: { inicio: Date; fim: Date; rotulo: string } | null
}

function rotuloDias(de: string, ate: string): string {
  return de === ate ? dataCurtaSP(de) : `${dataCurtaSP(de)} a ${dataCurtaSP(ate)}`
}

export function intervaloDoPeriodo(
  periodo: Periodo,
  agora: Date,
  de?: string | null,
  ate?: string | null,
): Intervalo {
  const hoje = diaSP(agora)
  const amanha = somarDias(hoje, 1)
  let ini: string | null
  let fimDia: string // exclusivo
  let p = periodo
  switch (p) {
    case 'hoje': ini = hoje; fimDia = amanha; break
    case 'ontem': ini = somarDias(hoje, -1); fimDia = hoje; break
    case '7d': ini = somarDias(hoje, -6); fimDia = amanha; break
    case '30d': ini = somarDias(hoje, -29); fimDia = amanha; break
    case 'mes': ini = primeiroDoMes(hoje); fimDia = amanha; break
    case 'mes-passado': ini = primeiroDoMes(hoje, -1); fimDia = primeiroDoMes(hoje); break
    case 'ano': ini = `${hoje.slice(0, 4)}-01-01`; fimDia = amanha; break
    case '12m': ini = primeiroDoMes(hoje, -11); fimDia = amanha; break
    case 'tudo': ini = null; fimDia = amanha; break
    case 'personalizado': {
      if (diaValido(de) && diaValido(ate)) {
        const [a, b] = de <= ate ? [de, ate] : [ate, de]
        ini = a
        fimDia = somarDias(b, 1)
      } else if (diaValido(de)) {
        ini = de
        fimDia = amanha > de ? amanha : somarDias(de, 1)
      } else {
        p = '30d'
        ini = somarDias(hoje, -29)
        fimDia = amanha
      }
      break
    }
  }
  const inicio = ini ? meiaNoiteSP(ini) : null
  const fim = meiaNoiteSP(fimDia)
  const ateDia = somarDias(fimDia, -1)
  const nome = PERIODOS.find((x) => x.id === p)?.rotulo
  const rotulo = p === 'personalizado' || !nome ? rotuloDias(ini ?? ateDia, ateDia) : nome

  let anterior: Intervalo['anterior'] = null
  if (inicio) {
    const fimEfetivo = Math.min(fim.getTime(), Math.max(agora.getTime(), inicio.getTime()))
    const corrido = fimEfetivo - inicio.getTime()
    let aIni: Date
    let limite: Date
    if (p === 'mes' || p === 'mes-passado') {
      aIni = meiaNoiteSP(primeiroDoMes(ini!, -1))
      limite = inicio
    } else if (p === 'ano') {
      aIni = meiaNoiteSP(`${Number(ini!.slice(0, 4)) - 1}-01-01`)
      limite = inicio
    } else if (p === '12m') {
      aIni = meiaNoiteSP(primeiroDoMes(ini!, -12))
      limite = inicio
    } else {
      aIni = new Date(inicio.getTime() - (fim.getTime() - inicio.getTime()))
      limite = inicio
    }
    // período de calendário já fechado (mês passado): compara com o mês
    // anterior INTEIRO, mesmo que ele tenha mais ou menos dias
    const fechado = agora.getTime() >= fim.getTime() && p !== '7d' && p !== '30d' && p !== 'hoje' && p !== 'ontem' && p !== 'personalizado'
    const aFim = new Date(fechado ? limite.getTime() : Math.min(aIni.getTime() + corrido, limite.getTime()))
    if (aFim > aIni) {
      const ultimoDia = diaSP(new Date(aFim.getTime() - 1))
      anterior = { inicio: aIni, fim: aFim, rotulo: rotuloDias(diaSP(aIni), ultimoDia) }
    }
  }
  return { periodo: p, inicio, fim, de: ini, ate: ateDia, rotulo, anterior }
}

// ── Contas do painel ────────────────────────────────────────────────────────

export interface Filtros {
  produto?: string | null
  canal?: Canal | null
}

export interface LinhaGrupo {
  nome: string
  vendas: number
  totalCentavos: number
}

export interface PontoSerie {
  chave: string
  rotulo: string
  vendas: number
  totalCentavos: number
}

export interface Resumo {
  faturamentoCentavos: number
  vendas: number
  ticketCentavos: number
  liquidoCentavos: number | null
  pendentes: { vendas: number; totalCentavos: number }
  reembolsos: { vendas: number; totalCentavos: number }
  testes: number
  anterior: { faturamentoCentavos: number; vendas: number } | null
  porProduto: LinhaGrupo[]
  porCanal: (LinhaGrupo & { canal: Canal })[]
  granularidade: 'dia' | 'mes'
  serie: PontoSerie[]
  lista: VendaCentral[]
  totalNaLista: number
}

export const LIMITE_LISTA = 200

function dentro(v: VendaCentral, inicio: Date | null, fim: Date): boolean {
  const t = new Date(v.data).getTime()
  if (isNaN(t)) return false
  return (!inicio || t >= inicio.getTime()) && t < fim.getTime()
}

function passaFiltros(v: VendaCentral, f: Filtros): boolean {
  if (f.produto && v.produto !== f.produto) return false
  if (f.canal && v.canal !== f.canal) return false
  return true
}

/** As vendas pagas entre inicio (null = desde sempre) e fim (exclusivo), com os filtros. */
export function pagasEntre(todas: VendaCentral[], inicio: Date | null, fim: Date, filtros: Filtros = {}): VendaCentral[] {
  return todas.filter((v) => v.status === 'pago' && passaFiltros(v, filtros) && dentro(v, inicio, fim))
}

/** As vendas do período com os filtros, da mais nova para a mais velha (status opcional). */
export function vendasDoPeriodo(todas: VendaCentral[], intervalo: Pick<Intervalo, 'inicio' | 'fim'>, filtros: Filtros = {}, status?: StatusVenda | null): VendaCentral[] {
  return todas
    .filter((v) => passaFiltros(v, filtros) && dentro(v, intervalo.inicio, intervalo.fim) && (!status || v.status === status))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
}

/** As últimas vendas pagas (o "ao vivo"), com os filtros e sem olhar o período. */
export function ultimasPagas(todas: VendaCentral[], filtros: Filtros = {}, quantas = 6): VendaCentral[] {
  return todas
    .filter((v) => v.status === 'pago' && passaFiltros(v, filtros) && !isNaN(new Date(v.data).getTime()))
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
    .slice(0, quantas)
}

function agrupar<K extends string>(vendas: VendaCentral[], chave: (v: VendaCentral) => K): Map<K, LinhaGrupo> {
  const m = new Map<K, LinhaGrupo>()
  for (const v of vendas) {
    const k = chave(v)
    const g = m.get(k) ?? { nome: k, vendas: 0, totalCentavos: 0 }
    g.vendas++
    g.totalCentavos += v.valorCentavos
    m.set(k, g)
  }
  return m
}

/** Chaves da série, do início ao fim (sem buracos: dia sem venda vale zero). */
export function chavesDaSerie(inicio: Date, fimExclusivo: Date, granularidade: 'dia' | 'mes'): string[] {
  const out: string[] = []
  const ultimo = diaSP(new Date(fimExclusivo.getTime() - 1))
  let dia = diaSP(inicio)
  if (granularidade === 'dia') {
    while (dia <= ultimo && out.length < 400) {
      out.push(dia)
      dia = somarDias(dia, 1)
    }
    return out
  }
  let mes = primeiroDoMes(dia)
  while (mes <= ultimo && out.length < 240) {
    out.push(mes.slice(0, 7))
    mes = primeiroDoMes(mes, 1)
  }
  return out
}

export function resumir(todas: VendaCentral[], intervalo: Intervalo, filtros: Filtros, agora: Date): Resumo {
  const filtradas = todas.filter((v) => passaFiltros(v, filtros))
  const doPeriodo = filtradas.filter((v) => dentro(v, intervalo.inicio, intervalo.fim))
  const pagas = doPeriodo.filter((v) => v.status === 'pago')
  const faturamentoCentavos = pagas.reduce((s, v) => s + v.valorCentavos, 0)
  const comLiquido = pagas.filter((v) => v.liquidoCentavos !== null)
  const pend = doPeriodo.filter((v) => v.status === 'pendente')
  const reemb = doPeriodo.filter((v) => v.status === 'reembolsado')

  let anterior: Resumo['anterior'] = null
  if (intervalo.anterior) {
    const a = filtradas.filter((v) => v.status === 'pago' && dentro(v, intervalo.anterior!.inicio, intervalo.anterior!.fim))
    anterior = { faturamentoCentavos: a.reduce((s, v) => s + v.valorCentavos, 0), vendas: a.length }
  }

  const porProduto = Array.from(agrupar(pagas, (v) => v.produto).values()).sort((a, b) => b.totalCentavos - a.totalCentavos || b.vendas - a.vendas)
  const porCanal = Array.from(agrupar(pagas, (v) => v.canal).entries())
    .map(([canal, g]) => ({ ...g, canal, nome: NOME_CANAL[canal] }))
    .sort((a, b) => b.totalCentavos - a.totalCentavos)

  // Série: começa no início do período (ou na primeira venda, em "Tudo") e
  // vai até hoje, nunca até amanhã.
  const primeira = filtradas.reduce<number | null>((min, v) => {
    const t = new Date(v.data).getTime()
    return isNaN(t) ? min : min === null || t < min ? t : min
  }, null)
  const iniSerie = intervalo.inicio ?? (primeira !== null ? meiaNoiteSP(diaSP(new Date(primeira))) : meiaNoiteSP(diaSP(agora)))
  const fimSerie = new Date(Math.max(iniSerie.getTime() + 1, Math.min(intervalo.fim.getTime(), meiaNoiteSP(somarDias(diaSP(agora), 1)).getTime())))
  const dias = (fimSerie.getTime() - iniSerie.getTime()) / DIA_MS
  const granularidade: 'dia' | 'mes' = dias <= 62 ? 'dia' : 'mes'
  const chaves = chavesDaSerie(iniSerie, fimSerie, granularidade)
  const pontos = new Map<string, PontoSerie>(
    chaves.map((c) => [c, { chave: c, rotulo: granularidade === 'dia' ? dataCurtaSP(c) : mesCurto(c), vendas: 0, totalCentavos: 0 }]),
  )
  for (const v of pagas) {
    const d = diaSP(new Date(v.data))
    const p = pontos.get(granularidade === 'dia' ? d : d.slice(0, 7))
    if (p) {
      p.vendas++
      p.totalCentavos += v.valorCentavos
    }
  }

  const ordenadas = [...doPeriodo].sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
  return {
    faturamentoCentavos,
    vendas: pagas.length,
    ticketCentavos: pagas.length ? Math.round(faturamentoCentavos / pagas.length) : 0,
    liquidoCentavos: comLiquido.length === pagas.length && pagas.length ? comLiquido.reduce((s, v) => s + (v.liquidoCentavos ?? 0), 0) : null,
    pendentes: { vendas: pend.length, totalCentavos: pend.reduce((s, v) => s + v.valorCentavos, 0) },
    reembolsos: { vendas: reemb.length, totalCentavos: reemb.reduce((s, v) => s + v.valorCentavos, 0) },
    testes: doPeriodo.filter((v) => v.status === 'teste').length,
    anterior,
    porProduto,
    porCanal,
    granularidade,
    serie: Array.from(pontos.values()),
    lista: ordenadas.slice(0, LIMITE_LISTA),
    totalNaLista: ordenadas.length,
  }
}

/** Produtos que já venderam (para o filtro), do que mais faturou ao que menos. */
export function produtosVendidos(todas: VendaCentral[]): string[] {
  const m = agrupar(todas.filter((v) => v.status === 'pago'), (v) => v.produto)
  for (const v of todas) if (!m.has(v.produto)) m.set(v.produto, { nome: v.produto, vendas: 0, totalCentavos: 0 })
  return Array.from(m.values()).sort((a, b) => b.totalCentavos - a.totalCentavos).map((g) => g.nome)
}

/** Variação em % (null quando não dá para comparar). */
export function variacao(atual: number, anterior: number | null | undefined): number | null {
  if (anterior === null || anterior === undefined || anterior === 0) return null
  return Math.round(((atual - anterior) / anterior) * 100)
}

// ── Formatação ──────────────────────────────────────────────────────────────

export function reais(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Sem centavos quando é redondo: "R$ 97" · "R$ 1.234,50". */
export function reaisCurto(centavos: number): string {
  const inteiro = centavos % 100 === 0
  return (centavos / 100).toLocaleString('pt-BR', {
    style: 'currency', currency: 'BRL',
    minimumFractionDigits: inteiro ? 0 : 2, maximumFractionDigits: inteiro ? 0 : 2,
  })
}

/** Eixo do gráfico: "R$ 800" · "R$ 1,2 mil" · "R$ 25 mil". */
export function reaisEixo(centavos: number): string {
  const r = centavos / 100
  if (r < 1000) return `R$ ${Math.round(r)}`
  const mil = r / 1000
  return `R$ ${mil.toLocaleString('pt-BR', { maximumFractionDigits: mil < 10 ? 1 : 0 })} mil`
}

/** "07/12/2026 14:05" (Brasília) */
export function dataHoraSP(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  const l = new Date(d.getTime() - FUSO_MS).toISOString()
  return `${l.slice(8, 10)}/${l.slice(5, 7)}/${l.slice(0, 4)} ${l.slice(11, 16)}`
}

/** "agora" · "há 5 min" · "há 3 h" · "ontem 14:05" · "05/12 14:05" (Brasília). */
export function haQuanto(iso: string, agora: Date): string {
  const t = new Date(iso).getTime()
  if (isNaN(t)) return '—'
  const min = Math.floor((agora.getTime() - t) / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const dia = diaSP(new Date(t))
  const hoje = diaSP(agora)
  const hora = dataHoraSP(iso).slice(11)
  if (dia === hoje) return `há ${Math.floor(min / 60)} h`
  if (dia === somarDias(hoje, -1)) return `ontem ${hora}`
  return `${dataCurtaSP(dia)} ${hora}`
}

// ── Registro à mão ──────────────────────────────────────────────────────────

export const FORMAS_MANUAIS = ['Pix', 'Cartão', 'Dinheiro', 'Transferência', 'Boleto', 'Outro']

export interface VendaManualLimpa {
  produto: string
  produto_id: string | null
  cliente: string
  email: string | null
  whatsapp: string | null
  valor_centavos: number
  status: 'pago' | 'pendente'
  forma: string | null
  data: string
  observacao: string | null
}

/** "1.234,56" · "1234.56" · "97" → centavos. */
export function centavosDoTexto(v: string): number | null {
  const t = String(v ?? '').replace(/[R$\s]/g, '')
  if (!t) return null
  // "1.500" é mil e quinhentos (ponto de milhar), não um e meio
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t
  if (!/^\d+(\.\d{1,2})?$/.test(normal)) return null
  return Math.round(Number(normal) * 100)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function validarVendaManual(
  d: {
    produto?: string; produtoId?: string; cliente?: string; email?: string; whatsapp?: string
    valor?: string; status?: string; forma?: string; dia?: string; observacao?: string
  },
  agora: Date,
): { ok: true; venda: VendaManualLimpa } | { ok: false; erro: string } {
  const produto = String(d.produto ?? '').trim().slice(0, 120)
  if (!produto) return { ok: false, erro: 'Diga o que foi vendido.' }
  const valor = centavosDoTexto(String(d.valor ?? ''))
  if (valor === null || valor <= 0) return { ok: false, erro: 'Valor inválido.' }
  if (valor > 100_000_00) return { ok: false, erro: 'Valor alto demais: confira.' }
  const email = String(d.email ?? '').trim().toLowerCase().slice(0, 160)
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, erro: 'E-mail inválido.' }
  const zap = String(d.whatsapp ?? '').replace(/\D/g, '').slice(0, 15)
  const hoje = diaSP(agora)
  const dia = diaValido(d.dia) ? d.dia : hoje
  if (dia > hoje) return { ok: false, erro: 'A data não pode ser no futuro.' }
  // no dia de hoje, a hora de agora; em outro dia, meio-dia (fica no dia certo em qualquer fuso)
  const data = dia === hoje ? agora.toISOString() : new Date(`${dia}T12:00:00-03:00`).toISOString()
  const forma = String(d.forma ?? '').trim().slice(0, 40)
  return {
    ok: true,
    venda: {
      produto,
      produto_id: d.produtoId && UUID.test(d.produtoId) ? d.produtoId : null,
      cliente: String(d.cliente ?? '').trim().slice(0, 120),
      email: email || null,
      whatsapp: zap.length >= 10 ? zap : null,
      valor_centavos: valor,
      status: d.status === 'pendente' ? 'pendente' : 'pago',
      forma: forma || null,
      data,
      observacao: String(d.observacao ?? '').trim().slice(0, 300) || null,
    },
  }
}

// ── Produtos avulsos (consultoria, mentoria, o que vier) ────────────────────

export interface ProdutoAvulsoLimpo {
  nome: string
  slug: string
  descricao: string
  preco_centavos: number
  checkout: boolean
  ativo: boolean
}

export function slugDoNome(nome: string): string {
  return nome
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60).replace(/-+$/g, '')
}

export function validarProdutoAvulso(d: {
  nome?: string; slug?: string; descricao?: string; preco?: string; checkout?: boolean; ativo?: boolean
}): { ok: true; produto: ProdutoAvulsoLimpo } | { ok: false; erro: string } {
  const nome = String(d.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  if (nome.length < 2) return { ok: false, erro: 'Dê um nome ao produto.' }
  const slug = slugDoNome(String(d.slug ?? '').trim() || nome)
  if (slug.length < 2) return { ok: false, erro: 'Endereço do produto inválido.' }
  const preco = centavosDoTexto(String(d.preco ?? ''))
  if (preco === null || preco < 100) return { ok: false, erro: 'Preço mínimo: R$ 1.' }
  if (preco > 100_000_00) return { ok: false, erro: 'Preço alto demais: confira.' }
  return {
    ok: true,
    produto: {
      nome,
      slug,
      descricao: String(d.descricao ?? '').trim().slice(0, 400),
      preco_centavos: preco,
      checkout: d.checkout !== false,
      ativo: d.ativo !== false,
    },
  }
}

// ── Aviso no celular ────────────────────────────────────────────────────────

export function textoDoAviso(
  v: { produto: string; cliente: string; centavos: number; forma: string | null; canal: Canal },
  hoje: { vendas: number; totalCentavos: number } | null,
): { titulo: string; corpo: string } {
  const partes = [v.cliente || null, v.forma, NOME_CANAL[v.canal]].filter(Boolean)
  const dia = hoje && hoje.vendas > 0 ? ` Hoje: ${hoje.vendas} ${hoje.vendas === 1 ? 'venda' : 'vendas'}, ${reaisCurto(hoje.totalCentavos)}.` : ''
  return {
    titulo: `💰 Venda: ${v.produto} · ${reaisCurto(v.centavos)}`,
    corpo: `${partes.join(' · ')}.${dia}`,
  }
}
