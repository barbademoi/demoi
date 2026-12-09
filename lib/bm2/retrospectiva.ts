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
  temDados: boolean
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
    diasLancados: Array.from(ganhos.values()).filter((v) => v > 0).length,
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
}

export interface RetroAno {
  ano: number
  rotuloBase: 'comissão' | 'faturamento'
  total: number
  fonte: 'faturamento' | 'equipe'
  meses: { mes: number; valor: number }[]
  melhorMes: { mes: number; valor: number } | null
  ranking: { id: string; nome: string; foto: string | null; total: number; meses: number; faixas: number; ouros: number }[]
  campeao: RetroAno['ranking'][number] | null
  maisFaixas: RetroAno['ranking'][number] | null
  temDados: boolean
}

export function montarRetroAno(e: EntradaRetroAno): RetroAno {
  // Uma base só no ano inteiro: o faturamento da casa só vale se todo mês com
  // número tiver o faturamento lançado; senão, a soma da equipe em todos.
  const porMes = Array.from({ length: 12 }, (_, i) => {
    const v = e.valores.get(i + 1)
    const soma = v ? Array.from(v.values()).reduce((s, x) => s + x, 0) : 0
    const fat = Number(e.casa.get(i + 1) ?? 0) || 0
    return { mes: i + 1, soma, fat }
  })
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
      for (let m = 1; m <= 12; m++) {
        const v = e.valores.get(m)?.get(b.id) ?? 0
        if (v <= 0) continue
        t += v
        n++
        const f = situacaoFaixa(v, e.faixas.get(m)?.get(b.id) ?? null).atingida
        if (f) faixas++
        if (f === 'ouro') ouros++
      }
      return { id: b.id, nome: b.nome, foto: b.foto, total: t, meses: n, faixas, ouros }
    })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)

  const maisFaixas = ranking.reduce<RetroAno['maisFaixas']>((m, r) => (r.faixas > 0 && (!m || r.faixas > m.faixas || (r.faixas === m.faixas && r.ouros > m.ouros)) ? r : m), null)

  return { ano: e.ano, rotuloBase: e.rotuloBase, total, fonte: usaFat ? 'faturamento' : 'equipe', meses, melhorMes, ranking, campeao: ranking[0] ?? null, maisFaixas, temDados: total > 0 }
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

  const [barbeiros, { data: lanc }, { data: lancAnt }, { data: meta }, { data: metaAnt }, { data: diarios }] = await Promise.all([
    lerBarbeiros(db, b.id),
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada, valor_faturamento, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano),
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada').eq('barbearia_id', b.id).eq('mes', ant.mes).eq('ano', ant.ano),
    db.from('metas').select('id, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, faturamento_acumulado, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    db.from('metas').select('faturamento_acumulado').eq('barbearia_id', b.id).eq('mes', ant.mes).eq('ano', ant.ano).maybeSingle(),
    db.from('lancamentos_diarios').select('barbeiro_id, data, valor').eq('barbearia_id', b.id).gte('data', ciclo.inicioIso).lte('data', ciclo.fimIso).limit(5000),
  ])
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
  const mapaAnt = new Map<string, number>()
  for (const l of (lancAnt ?? []) as { barbeiro_id: string; comissao_acumulada: number | null }[]) mapaAnt.set(l.barbeiro_id, Number(l.comissao_acumulada) || 0)
  const faixas = new Map<string, Faixas>()
  for (const x of (mi ?? []) as { barbeiro_id: string; bronze_comm: number; prata_comm: number; ouro_comm: number }[]) {
    faixas.set(x.barbeiro_id, { bronze: Number(x.bronze_comm) || 0, prata: Number(x.prata_comm) || 0, ouro: Number(x.ouro_comm) || 0 })
  }
  const somaAnt = Array.from(mapaAnt.values()).reduce((s, v) => s + v, 0)
  const fatAnt = Number(metaAnt?.faturamento_acumulado) || 0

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
  })
}

export async function carregarRetroAno(db: Db, b: BarbeariaRetro, ano: number): Promise<RetroAno> {
  const base = valorBase(b.modo_meta as never, b.base_meta as never)
  const [barbeiros, { data: lanc }, { data: metas }] = await Promise.all([
    lerBarbeiros(db, b.id),
    db.from('lancamentos').select('barbeiro_id, mes, comissao_acumulada').eq('barbearia_id', b.id).eq('ano', ano),
    db.from('metas').select('id, mes, faturamento_acumulado').eq('barbearia_id', b.id).eq('ano', ano),
  ])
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
  return montarRetroAno({ ano, rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão', barbeiros, valores, faixas, casa })
}

/** Lê "2026-11" → { mes: 11, ano: 2026 }. */
export function lerMesParam(v: string | undefined | null): { mes: number; ano: number } | null {
  const m = /^(\d{4})-(\d{1,2})$/.exec(v ?? '')
  if (!m) return null
  const ano = Number(m[1]), mes = Number(m[2])
  if (mes < 1 || mes > 12 || ano < 2020 || ano > 2100) return null
  return { mes, ano }
}
