/**
 * BarberMeta 2.0 · Retrospectiva do mês e do ano.
 *
 * O resumo para mandar no grupo da equipe (e nos stories): quanto a casa fez,
 * quem bateu cada faixa, quem mais evoluiu, o melhor dia.
 *
 * As contas são puras (montarRetroMes / montarRetroAno); os carregadores só
 * leem as mesmas tabelas do painel (lancamentos, metas, metas_individuais,
 * lancamentos_diarios). "valor" é sempre o valor da meta (comissao_acumulada,
 * que espelha a comissão OU o faturamento, conforme a barbearia). Nada aqui
 * calcula comissão.
 */
import { cicloDeData, cicloAtual, hojeBrasil } from '@/lib/ciclo'
import { valorBase, mostraFaturamento } from '@/lib/modoMeta'
import { situacaoFaixa, type NomeFaixa } from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

type Faixas = { bronze: number; prata: number; ouro: number }

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeMes = (m: number) => MESES[(m - 1 + 12) % 12]

// ── Mês ──────────────────────────────────────────────────────────────────────

export interface EntradaRetroMes {
  label: string
  mes: number
  ano: number
  rotuloBase: 'comissão' | 'faturamento'
  mostrarTicket: boolean
  barbeiros: { id: string; nome: string; foto: string | null; recepcao: boolean }[]
  lanc: Map<string, { valor: number; faturamento: number | null; atendimentos: number }>
  lancAnterior: Map<string, number>
  faixas: Map<string, Faixas>
  casa: { faturamento: number | null; atendimentos: number | null; faixas: Faixas | null }
  /** Mês anterior: faturamento lançado da casa e soma da equipe (compara só o que é igual). */
  casaAnterior: { faturamento: number | null; soma: number }
  /** Fotos diárias do acumulado (lancamentos_diarios.valor), do mês. */
  diarios: { barbeiro_id: string; data: string; valor: number }[]
  /** Dias do ciclo (ISO), para o gráfico do dia a dia. */
  diasCiclo?: string[]
  /** Meses antes deste (do mais antigo ao mais novo): valor de cada barbeiro e faturamento lançado da casa. */
  historico?: { mes: number; ano: number; valores: Map<string, number>; faturamento: number | null }[]
}

export interface LinhaRetro {
  id: string
  nome: string
  foto: string | null
  valor: number
  anterior: number
  variacao: number | null
  faixa: NomeFaixa | null
  atendimentos: number
  ticket: number | null
  posicao: number
  /** % da faixa mais alta (null = sem meta). */
  pctMeta: number | null
  /** Passou o melhor mês dele nos meses anteriores (com pelo menos 2 meses de história). */
  recorde: boolean
}

export interface RetroMes {
  label: string
  mes: number
  ano: number
  rotuloBase: 'comissão' | 'faturamento'
  casa: { valor: number; fonte: 'faturamento' | 'equipe'; anterior: number; variacao: number | null; faixa: NomeFaixa | null; atendimentos: number; ticket: number | null }
  ranking: LinhaRetro[]
  campeao: LinhaRetro | null
  maisEvoluiu: LinhaRetro | null
  maisAtendimentos: LinhaRetro | null
  melhorTicket: LinhaRetro | null
  faixas: Record<NomeFaixa, string[]>
  melhorDia: { iso: string; valor: number } | null
  /** Melhor dia de cada barbeiro (id → dia). */
  melhorDiaPor: Record<string, { iso: string; valor: number }>
  diasLancados: number
  /** Ganho da equipe em cada dia do ciclo. */
  dias: { iso: string; valor: number }[]
  /** Ganho de cada barbeiro em cada dia do ciclo (mesma ordem de `dias`). */
  diasPor: Record<string, number[]>
  melhorSemana: { inicio: string; fim: string; valor: number } | null
  /** Dia da semana que mais rendeu (0 = domingo). */
  diaForte: { dia: number; nome: string; pct: number } | null
  /** Média da equipe por dia com lançamento. */
  mediaPorDia: number | null
  metas: { bateram: number; comMeta: number }
  /** Últimos meses até este (do mais antigo ao mais novo), numa base só. */
  seisMeses: { mes: number; ano: number; valor: number; atual: boolean }[]
  seisMesesFonte: 'faturamento' | 'equipe'
  /** Valor de cada barbeiro nos últimos meses, incluindo este. */
  historicoPor: Record<string, { mes: number; ano: number; valor: number }[]>
  temDados: boolean
}

export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

function diaDaSemana(iso: string): number {
  return new Date(`${iso}T12:00:00Z`).getUTCDay()
}

/** Segunda-feira da semana do dia (ISO). */
function inicioDaSemana(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  const volta = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - volta)
  return d.toISOString().slice(0, 10)
}

/** Semana (seg a dom) que mais rendeu, dentro dos dias dados. */
export function melhorSemanaDe(dias: { iso: string; valor: number }[]): RetroMes['melhorSemana'] {
  const grupos = new Map<string, { inicio: string; fim: string; valor: number }>()
  for (const d of dias) {
    const k = inicioDaSemana(d.iso)
    const g = grupos.get(k) ?? { inicio: d.iso, fim: d.iso, valor: 0 }
    if (d.iso < g.inicio) g.inicio = d.iso
    if (d.iso > g.fim) g.fim = d.iso
    g.valor += d.valor
    grupos.set(k, g)
  }
  let melhor: RetroMes['melhorSemana'] = null
  grupos.forEach((g) => { if (g.valor > 0 && (!melhor || g.valor > melhor.valor)) melhor = g })
  return melhor
}

/** Dia da semana mais forte. Só com pelo menos 7 dias lançados (antes disso não diz nada). */
export function diaForteDe(dias: { iso: string; valor: number }[]): RetroMes['diaForte'] {
  const comValor = dias.filter((d) => d.valor > 0)
  if (comValor.length < 7) return null
  const soma = new Array(7).fill(0) as number[]
  for (const d of comValor) soma[diaDaSemana(d.iso)] += d.valor
  const total = soma.reduce((a, b) => a + b, 0)
  if (!(total > 0)) return null
  let dia = 0
  for (let i = 1; i < 7; i++) if (soma[i] > soma[dia]) dia = i
  return { dia, nome: DIAS_SEMANA[dia], pct: soma[dia] / total }
}

const variacao = (agora: number, antes: number) => (antes > 0 ? (agora - antes) / antes : null)

/** Ganho de cada dia somando a equipe, a partir das fotos do acumulado. */
export function ganhosPorDia(diarios: EntradaRetroMes['diarios']): Map<string, number> {
  const porBarbeiro = new Map<string, { data: string; valor: number }[]>()
  for (const d of diarios) {
    const l = porBarbeiro.get(d.barbeiro_id) ?? []
    l.push({ data: d.data, valor: Number(d.valor) || 0 })
    porBarbeiro.set(d.barbeiro_id, l)
  }
  const dia = new Map<string, number>()
  porBarbeiro.forEach((l) => {
    l.sort((a, b) => a.data.localeCompare(b.data))
    let ultimo = 0
    for (const x of l) {
      const g = Math.max(0, x.valor - ultimo)
      if (x.valor > ultimo) ultimo = x.valor
      dia.set(x.data, (dia.get(x.data) ?? 0) + g)
    }
  })
  return dia
}

export function montarRetroMes(e: EntradaRetroMes): RetroMes {
  const linhas: LinhaRetro[] = e.barbeiros
    .filter((b) => !b.recepcao)
    .map((b) => {
      const l = e.lanc.get(b.id)
      const valor = l?.valor ?? 0
      const anterior = e.lancAnterior.get(b.id) ?? 0
      const fat = l?.faturamento ?? null
      const atend = l?.atendimentos ?? 0
      return {
        id: b.id,
        nome: b.nome,
        foto: b.foto,
        valor,
        anterior,
        variacao: valor > 0 ? variacao(valor, anterior) : null,
        faixa: situacaoFaixa(valor, e.faixas.get(b.id) ?? null).atingida,
        atendimentos: atend,
        ticket: e.mostrarTicket && fat && atend > 0 ? fat / atend : null,
        posicao: 0,
        pctMeta: (() => { const sf = situacaoFaixa(valor, e.faixas.get(b.id) ?? null); return sf.temMeta ? sf.pctTopo : null })(),
        recorde: (() => {
          const antes = (e.historico ?? []).map((h) => h.valores.get(b.id) ?? 0).filter((v) => v > 0)
          return antes.length >= 2 && valor > Math.max(...antes)
        })(),
      }
    })
    .filter((l) => l.valor > 0 || l.atendimentos > 0)
    .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome))
  linhas.forEach((l, i) => { l.posicao = i + 1 })

  const soma = linhas.reduce((s, l) => s + l.valor, 0)
  const usaFat = (e.casa.faturamento ?? 0) > 0
  const valorCasa = usaFat ? (e.casa.faturamento as number) : soma
  // Faturamento só compara com faturamento; soma da equipe, com soma da equipe.
  const anteriorCasa = usaFat ? Math.max(0, e.casaAnterior.faturamento ?? 0) : e.casaAnterior.soma
  const atendCasa = (e.casa.atendimentos ?? 0) > 0 ? (e.casa.atendimentos as number) : linhas.reduce((s, l) => s + l.atendimentos, 0)
  const ticketCasa = e.mostrarTicket && (e.casa.faturamento ?? 0) > 0 && atendCasa > 0 ? (e.casa.faturamento as number) / atendCasa : null

  const maior = <T,>(lista: T[], f: (x: T) => number | null): T | null => {
    let melhor: T | null = null
    let mv = -Infinity
    for (const x of lista) {
      const v = f(x)
      if (v != null && v > mv) { mv = v; melhor = x }
    }
    return melhor
  }

  const faixas: Record<NomeFaixa, string[]> = { ouro: [], prata: [], bronze: [] }
  for (const l of linhas) if (l.faixa) faixas[l.faixa].push(l.nome)

  const ganhos = ganhosPorDia(e.diarios)
  let melhorDia: RetroMes['melhorDia'] = null
  ganhos.forEach((v, iso) => { if (v > 0 && (!melhorDia || v > melhorDia.valor)) melhorDia = { iso, valor: v } })

  const melhorDiaPor: RetroMes['melhorDiaPor'] = {}
  for (const l of linhas) {
    const g = ganhosPorDia(e.diarios.filter((d) => d.barbeiro_id === l.id))
    g.forEach((v, iso) => { if (v > 0 && (!melhorDiaPor[l.id] || v > melhorDiaPor[l.id].valor)) melhorDiaPor[l.id] = { iso, valor: v } })
  }

  const evoluiu = maior(linhas.filter((l) => l.anterior > 0 && l.valor > l.anterior), (l) => l.variacao)

  // Dia a dia: todos os dias do ciclo (ou só os que tiveram foto, se o ciclo não veio).
  const isoDias = e.diasCiclo && e.diasCiclo.length ? e.diasCiclo : Array.from(ganhos.keys()).sort()
  const dias = isoDias.map((iso) => ({ iso, valor: ganhos.get(iso) ?? 0 }))
  const diasPor: RetroMes['diasPor'] = {}
  for (const l of linhas) {
    const g = ganhosPorDia(e.diarios.filter((d) => d.barbeiro_id === l.id))
    diasPor[l.id] = isoDias.map((iso) => g.get(iso) ?? 0)
  }
  const somaGanhos = dias.reduce((t, d) => t + d.valor, 0)
  const diasLancados = dias.filter((d) => d.valor > 0).length

  // Últimos meses numa base só: faturamento só se este mês e todos os anteriores com número o tiverem.
  const hist = e.historico ?? []
  const somaHist = (h: (typeof hist)[number]) => Array.from(h.valores.values()).reduce((t, v) => t + v, 0)
  const histComDados = hist.filter((h) => somaHist(h) > 0 || (h.faturamento ?? 0) > 0)
  const serieFat = usaFat && histComDados.every((h) => (h.faturamento ?? 0) > 0)
  const seisMeses: RetroMes['seisMeses'] = [
    ...hist.map((h) => ({ mes: h.mes, ano: h.ano, valor: serieFat ? h.faturamento ?? 0 : somaHist(h), atual: false })),
    { mes: e.mes, ano: e.ano, valor: serieFat ? valorCasa : soma, atual: true },
  ]
  const historicoPor: RetroMes['historicoPor'] = {}
  for (const l of linhas) {
    historicoPor[l.id] = [
      ...hist.map((h) => ({ mes: h.mes, ano: h.ano, valor: h.valores.get(l.id) ?? 0 })),
      { mes: e.mes, ano: e.ano, valor: l.valor },
    ]
  }

  return {
    label: e.label,
    mes: e.mes,
    ano: e.ano,
    rotuloBase: e.rotuloBase,
    casa: {
      valor: valorCasa,
      fonte: usaFat ? 'faturamento' : 'equipe',
      anterior: anteriorCasa,
      variacao: valorCasa > 0 ? variacao(valorCasa, anteriorCasa) : null,
      faixa: situacaoFaixa(valorCasa, e.casa.faixas).atingida,
      atendimentos: atendCasa,
      ticket: ticketCasa,
    },
    ranking: linhas,
    campeao: linhas[0] ?? null,
    maisEvoluiu: evoluiu,
    maisAtendimentos: maior(linhas, (l) => (l.atendimentos > 0 ? l.atendimentos : null)),
    melhorTicket: e.mostrarTicket ? maior(linhas.filter((l) => l.atendimentos >= 10), (l) => l.ticket) : null,
    faixas,
    melhorDia,
    melhorDiaPor,
    diasLancados,
    dias,
    diasPor,
    melhorSemana: melhorSemanaDe(dias),
    diaForte: diaForteDe(dias),
    mediaPorDia: diasLancados > 0 ? somaGanhos / diasLancados : null,
    metas: { bateram: linhas.filter((l) => l.faixa).length, comMeta: linhas.filter((l) => l.pctMeta != null).length },
    seisMeses,
    seisMesesFonte: serieFat ? 'faturamento' : 'equipe',
    historicoPor,
    temDados: valorCasa > 0 || linhas.length > 0,
  }
}

// ── Ano ──────────────────────────────────────────────────────────────────────

export interface EntradaRetroAno {
  ano: number
  rotuloBase: 'comissão' | 'faturamento'
  barbeiros: { id: string; nome: string; foto: string | null; recepcao: boolean }[]
  /** Por mês (1..12): valor de cada barbeiro. */
  valores: Map<number, Map<string, number>>
  /** Por mês: faixas de cada barbeiro. */
  faixas: Map<number, Map<string, Faixas>>
  /** Por mês: faturamento lançado da casa (0/null = usa a soma). */
  casa: Map<number, number | null>
  /** O ano anterior, para comparar (mesma regra de base). */
  anoAnterior?: { valores: Map<number, Map<string, number>>; casa: Map<number, number | null> }
}

export interface RetroAno {
  ano: number
  rotuloBase: 'comissão' | 'faturamento'
  total: number
  fonte: 'faturamento' | 'equipe'
  meses: { mes: number; valor: number }[]
  melhorMes: { mes: number; valor: number } | null
  ranking: { id: string; nome: string; foto: string | null; total: number; meses: number; faixas: number; ouros: number; melhorMes: { mes: number; valor: number } | null }[]
  campeao: RetroAno['ranking'][number] | null
  maisFaixas: RetroAno['ranking'][number] | null
  /** Total do ano anterior na mesma base (null = não dá para comparar). */
  anterior: { total: number; variacao: number | null } | null
  mediaMes: number | null
  metasNoAno: number
  ourosNoAno: number
  temDados: boolean
}

function porMesDoAno(valores: Map<number, Map<string, number>>, casa: Map<number, number | null>) {
  return Array.from({ length: 12 }, (_, i) => {
    const v = valores.get(i + 1)
    const soma = v ? Array.from(v.values()).reduce((s, x) => s + x, 0) : 0
    const fat = Number(casa.get(i + 1) ?? 0) || 0
    return { mes: i + 1, soma, fat }
  })
}

export function montarRetroAno(e: EntradaRetroAno): RetroAno {
  // Uma base só no ano inteiro: o faturamento da casa só vale se todo mês com
  // número tiver o faturamento lançado; senão, a soma da equipe em todos.
  const porMes = porMesDoAno(e.valores, e.casa)
  const comDados = porMes.filter((x) => x.soma > 0 || x.fat > 0)
  const usaFat = comDados.length > 0 && comDados.every((x) => x.fat > 0)
  const meses: RetroAno['meses'] = comDados
    .map((x) => ({ mes: x.mes, valor: usaFat ? x.fat : x.soma }))
    .filter((x) => x.valor > 0)
  const total = meses.reduce((s, x) => s + x.valor, 0)
  const melhorMes = meses.reduce<RetroAno['melhorMes']>((m, x) => (!m || x.valor > m.valor ? x : m), null)

  const ranking = e.barbeiros
    .filter((b) => !b.recepcao)
    .map((b) => {
      let t = 0, n = 0, faixas = 0, ouros = 0
      let melhorMesB: { mes: number; valor: number } | null = null
      for (let m = 1; m <= 12; m++) {
        const v = e.valores.get(m)?.get(b.id) ?? 0
        if (v <= 0) continue
        t += v
        n++
        if (!melhorMesB || v > melhorMesB.valor) melhorMesB = { mes: m, valor: v }
        const f = situacaoFaixa(v, e.faixas.get(m)?.get(b.id) ?? null).atingida
        if (f) faixas++
        if (f === 'ouro') ouros++
      }
      return { id: b.id, nome: b.nome, foto: b.foto, total: t, meses: n, faixas, ouros, melhorMes: melhorMesB }
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)

  const maisFaixas = ranking.reduce<RetroAno['maisFaixas']>((m, r) => (r.faixas > 0 && (!m || r.faixas > m.faixas || (r.faixas === m.faixas && r.ouros > m.ouros)) ? r : m), null)

  // Ano anterior: só compara se der para usar a mesma base.
  let anterior: RetroAno['anterior'] = null
  if (e.anoAnterior) {
    const pm = porMesDoAno(e.anoAnterior.valores, e.anoAnterior.casa).filter((x) => x.soma > 0 || x.fat > 0)
    const podeFat = pm.length > 0 && pm.every((x) => x.fat > 0)
    const t = usaFat ? (podeFat ? pm.reduce((s, x) => s + x.fat, 0) : 0) : pm.reduce((s, x) => s + x.soma, 0)
    if (t > 0) anterior = { total: t, variacao: total > 0 ? variacao(total, t) : null }
  }

  return {
    ano: e.ano,
    rotuloBase: e.rotuloBase,
    total,
    fonte: usaFat ? 'faturamento' : 'equipe',
    meses,
    melhorMes,
    ranking,
    campeao: ranking[0] ?? null,
    maisFaixas,
    anterior,
    mediaMes: meses.length ? total / meses.length : null,
    metasNoAno: ranking.reduce((s, r) => s + r.faixas, 0),
    ourosNoAno: ranking.reduce((s, r) => s + r.ouros, 0),
    temDados: total > 0,
  }
}

// ── Carregadores ─────────────────────────────────────────────────────────────

export interface BarbeariaRetro {
  id: string
  nome: string
  logo_url: string | null
  dia_fechamento: number | null
  modo_meta: string | null
  base_meta: string | null
}

/** O ciclo que acabou de fechar (o anterior ao atual). */
export function cicloAnterior(diaFechamento: number, hoje = hojeBrasil()) {
  const atual = cicloAtual(diaFechamento, hoje)
  const ref = new Date(atual.inicio)
  ref.setDate(ref.getDate() - 1)
  return cicloDeData(ref, diaFechamento)
}

/** Ciclo de um (mes, ano) de referência. */
export function cicloDoMes(mes: number, ano: number, diaFechamento: number) {
  return cicloDeData(new Date(ano, mes - 1, diaFechamento, 12, 0, 0), diaFechamento)
}

function mesAntes(mes: number, ano: number) {
  return mes === 1 ? { mes: 12, ano: ano - 1 } : { mes: mes - 1, ano }
}

async function lerBarbeiros(db: Db, barbeariaId: string) {
  const { data } = await db.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', barbeariaId)
  return ((data ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .map((b) => ({ id: b.id, nome: b.nome, foto: b.foto_url, recepcao: b.tipo === 'recepcionista' }))
}

export async function carregarRetroMes(db: Db, b: BarbeariaRetro, mes: number, ano: number): Promise<RetroMes> {
  const diaFech = b.dia_fechamento ?? 1
  const ciclo = cicloDoMes(mes, ano, diaFech)
  const ant = mesAntes(mes, ano)
  const base = valorBase(b.modo_meta as never, b.base_meta as never)

  // Os 5 meses antes deste: para comparar com o mês anterior, o gráfico de 6 meses e os recordes.
  const periodos = mesesAntesDe(mes, ano, 5)
  const filtro = periodos.map((p) => `and(mes.eq.${p.mes},ano.eq.${p.ano})`).join(',')

  const [barbeiros, { data: lanc }, { data: lancHist }, { data: meta }, { data: metasHist }, { data: diarios }] = await Promise.all([
    lerBarbeiros(db, b.id),
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada, valor_faturamento, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano),
    db.from('lancamentos').select('barbeiro_id, mes, ano, comissao_acumulada').eq('barbearia_id', b.id).or(filtro),
    db.from('metas').select('id, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, faturamento_acumulado, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    db.from('metas').select('mes, ano, faturamento_acumulado').eq('barbearia_id', b.id).or(filtro),
    db.from('lancamentos_diarios').select('barbeiro_id, data, valor').eq('barbearia_id', b.id).gte('data', ciclo.inicioIso).lte('data', ciclo.fimIso).limit(5000),
  ])
  const historico = periodos.map((p) => {
    const valores = new Map<string, number>()
    for (const l of (lancHist ?? []) as { barbeiro_id: string; mes: number; ano: number; comissao_acumulada: number | null }[]) {
      if (l.mes === p.mes && l.ano === p.ano) valores.set(l.barbeiro_id, Number(l.comissao_acumulada) || 0)
    }
    const m = ((metasHist ?? []) as { mes: number; ano: number; faturamento_acumulado: number | null }[]).find((x) => x.mes === p.mes && x.ano === p.ano)
    const fat = Number(m?.faturamento_acumulado) || 0
    return { mes: p.mes, ano: p.ano, valores, faturamento: fat > 0 ? fat : null }
  })
  const doAnterior = historico.find((h) => h.mes === ant.mes && h.ano === ant.ano)
  const { data: mi } = meta?.id
    ? await db.from('metas_individuais').select('barbeiro_id, bronze_comm, prata_comm, ouro_comm').eq('meta_id', meta.id)
    : { data: [] }

  const mapaLanc = new Map<string, { valor: number; faturamento: number | null; atendimentos: number }>()
  for (const l of (lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | null; valor_faturamento: number | null; numero_atendimentos: number | null }[]) {
    mapaLanc.set(l.barbeiro_id, {
      valor: Number(l.comissao_acumulada) || 0,
      faturamento: l.valor_faturamento != null ? Number(l.valor_faturamento) : base === 'faturamento' ? Number(l.comissao_acumulada) || null : null,
      atendimentos: Number(l.numero_atendimentos) || 0,
    })
  }
  const mapaAnt = new Map<string, number>(doAnterior ? Array.from(doAnterior.valores.entries()) : [])
  const faixas = new Map<string, Faixas>()
  for (const x of (mi ?? []) as { barbeiro_id: string; bronze_comm: number; prata_comm: number; ouro_comm: number }[]) {
    faixas.set(x.barbeiro_id, { bronze: Number(x.bronze_comm) || 0, prata: Number(x.prata_comm) || 0, ouro: Number(x.ouro_comm) || 0 })
  }
  const somaAnt = Array.from(mapaAnt.values()).reduce((s, v) => s + v, 0)
  const fatAnt = doAnterior?.faturamento ?? 0

  return montarRetroMes({
    label: ciclo.label,
    mes,
    ano,
    rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão',
    mostrarTicket: mostraFaturamento((b.modo_meta ?? 'comissao') as never),
    barbeiros,
    lanc: mapaLanc,
    lancAnterior: mapaAnt,
    faixas,
    casa: {
      faturamento: Number(meta?.faturamento_acumulado) || null,
      atendimentos: Number(meta?.numero_atendimentos) || null,
      faixas: meta ? { bronze: Number(meta.meta_coletiva_bronze) || 0, prata: Number(meta.meta_coletiva_prata) || 0, ouro: Number(meta.meta_coletiva) || 0 } : null,
    },
    casaAnterior: { faturamento: fatAnt > 0 ? fatAnt : null, soma: somaAnt },
    diarios: ((diarios ?? []) as { barbeiro_id: string; data: string; valor: number | null }[]).map((d) => ({ barbeiro_id: d.barbeiro_id, data: d.data, valor: Number(d.valor) || 0 })),
    diasCiclo: diasEntre(ciclo.inicioIso, ciclo.fimIso),
    historico,
  })
}

/** Os `n` meses antes de (mes, ano), do mais antigo ao mais novo. */
export function mesesAntesDe(mes: number, ano: number, n: number): { mes: number; ano: number }[] {
  const out: { mes: number; ano: number }[] = []
  for (let i = n; i >= 1; i--) {
    let m = mes - i
    let a = ano
    while (m <= 0) { m += 12; a -= 1 }
    out.push({ mes: m, ano: a })
  }
  return out
}

/** Todos os dias de inicio a fim (ISO), no máximo 62. */
export function diasEntre(inicio: string, fim: string): string[] {
  const out: string[] = []
  const d = new Date(`${inicio}T12:00:00Z`)
  const f = new Date(`${fim}T12:00:00Z`)
  while (d <= f && out.length < 62) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

export async function carregarRetroAno(db: Db, b: BarbeariaRetro, ano: number): Promise<RetroAno> {
  const base = valorBase(b.modo_meta as never, b.base_meta as never)
  const [barbeiros, { data: lanc }, { data: metas }, { data: lancAntes }, { data: metasAntes }] = await Promise.all([
    lerBarbeiros(db, b.id),
    db.from('lancamentos').select('barbeiro_id, mes, comissao_acumulada').eq('barbearia_id', b.id).eq('ano', ano),
    db.from('metas').select('id, mes, faturamento_acumulado').eq('barbearia_id', b.id).eq('ano', ano),
    db.from('lancamentos').select('barbeiro_id, mes, comissao_acumulada').eq('barbearia_id', b.id).eq('ano', ano - 1),
    db.from('metas').select('mes, faturamento_acumulado').eq('barbearia_id', b.id).eq('ano', ano - 1),
  ])
  const valoresAntes = new Map<number, Map<string, number>>()
  for (const l of (lancAntes ?? []) as { barbeiro_id: string; mes: number; comissao_acumulada: number | null }[]) {
    const mm = valoresAntes.get(l.mes) ?? new Map<string, number>()
    mm.set(l.barbeiro_id, Number(l.comissao_acumulada) || 0)
    valoresAntes.set(l.mes, mm)
  }
  const casaAntes = new Map<number, number | null>()
  for (const m of (metasAntes ?? []) as { mes: number; faturamento_acumulado: number | null }[]) casaAntes.set(m.mes, Number(m.faturamento_acumulado) || null)
  const metaIds = ((metas ?? []) as { id: string }[]).map((m) => m.id)
  const { data: mi } = metaIds.length
    ? await db.from('metas_individuais').select('meta_id, barbeiro_id, bronze_comm, prata_comm, ouro_comm').in('meta_id', metaIds)
    : { data: [] }
  const mesDaMeta = new Map<string, number>()
  const casa = new Map<number, number | null>()
  for (const m of (metas ?? []) as { id: string; mes: number; faturamento_acumulado: number | null }[]) {
    mesDaMeta.set(m.id, m.mes)
    casa.set(m.mes, Number(m.faturamento_acumulado) || null)
  }
  const valores = new Map<number, Map<string, number>>()
  for (const l of (lanc ?? []) as { barbeiro_id: string; mes: number; comissao_acumulada: number | null }[]) {
    const mm = valores.get(l.mes) ?? new Map<string, number>()
    mm.set(l.barbeiro_id, Number(l.comissao_acumulada) || 0)
    valores.set(l.mes, mm)
  }
  const faixas = new Map<number, Map<string, Faixas>>()
  for (const x of (mi ?? []) as { meta_id: string; barbeiro_id: string; bronze_comm: number; prata_comm: number; ouro_comm: number }[]) {
    const m = mesDaMeta.get(x.meta_id)
    if (!m) continue
    const mm = faixas.get(m) ?? new Map<string, Faixas>()
    mm.set(x.barbeiro_id, { bronze: Number(x.bronze_comm) || 0, prata: Number(x.prata_comm) || 0, ouro: Number(x.ouro_comm) || 0 })
    faixas.set(m, mm)
  }
  return montarRetroAno({
    ano,
    rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão',
    barbeiros,
    valores,
    faixas,
    casa,
    anoAnterior: valoresAntes.size || casaAntes.size ? { valores: valoresAntes, casa: casaAntes } : undefined,
  })
}

/** Lê "2026-11" → { mes: 11, ano: 2026 }. */
export function lerMesParam(v: string | undefined | null): { mes: number; ano: number } | null {
  const m = /^(\d{4})-(\d{1,2})$/.exec(v ?? '')
  if (!m) return null
  const ano = Number(m[1]), mes = Number(m[2])
  if (mes < 1 || mes > 12 || ano < 2020 || ano > 2100) return null
  return { mes, ano }
}
