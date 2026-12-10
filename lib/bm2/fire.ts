/**
 * DEMÔI FIRE dentro do 2.0 (/v2/fire): as contas da tela, sem banco.
 *
 * Usa as mesmas regras da Central (lib/centralVendas: regras.ts e lucro.ts),
 * só que devolve tudo em REAIS para os componentes do 2.0. Pura: a página
 * passa as vendas, as taxas, os custos e a meta; a prévia passa exemplos.
 */
import {
  diaSP, intervaloDoPeriodo, meiaNoiteSP, pagasEntre, resumir, somarDias, ultimasPagas, variacao,
  NOME_CANAL, type Canal, type Periodo, type VendaCentral,
} from '@/lib/centralVendas/regras'
import { resumirLucro, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import type { InfoAnel } from '@/components/bm2/AneisTriplos'

export const PERIODOS_FIRE: { id: Periodo; rotulo: string }[] = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: '7d', rotulo: '7 dias' },
  { id: 'mes', rotulo: 'Este mês' },
  { id: '30d', rotulo: '30 dias' },
  { id: 'mes-passado', rotulo: 'Mês passado' },
  { id: '12m', rotulo: '12 meses' },
]

export function periodoFire(v: string | undefined): Periodo {
  return PERIODOS_FIRE.some((p) => p.id === v) ? (v as Periodo) : 'mes'
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const r$ = (centavos: number) => centavos / 100

export interface MesFire {
  nome: string
  /** todos os dias do mês, "AAAA-MM-DD" */
  dias: string[]
  /** faturamento acumulado (R$) até hoje */
  curva: number[]
  /** ritmo do alvo (R$), um valor por dia do mês; vazio sem alvo */
  reta: number[]
  faturamento: number
  vendas: number
  hoje: number
  vendasHoje: number
  /** a meta gravada (R$) ou null */
  meta: number | null
  /** o que os anéis usam: a meta, ou o mês passado inteiro sem meta */
  alvo: number | null
  alvoTipo: 'meta' | 'mes-passado' | null
  falta: number
  porDia: number
  diasRestantes: number
  previsao: number | null
  /** % contra o mesmo ponto do mês passado */
  delta: number | null
  lucro: number
  margemPct: number | null
  /** faturamento por dia (R$), até hoje, para o mini gráfico */
  porDiaSerie: number[]
}

export interface PeriodoFire {
  id: Periodo
  rotulo: string
  rotuloAnterior: string | null
  faturamento: number
  vendas: number
  ticket: number
  lucro: number
  margemPct: number | null
  taxas: number
  custos: number | null
  pendentes: { vendas: number; total: number }
  reembolsos: { vendas: number; total: number }
  deltaFaturamento: number | null
  deltaVendas: number | null
  deltaLucro: number | null
  granularidade: 'dia' | 'mes'
  serie: { chave: string; rotulo: string; valor: number; vendas: number }[]
  porProduto: { nome: string; vendas: number; valor: number; pct: number }[]
  porCanal: { nome: string; canal: Canal; vendas: number; valor: number; pct: number }[]
}

export interface AoVivoFire {
  id: string
  produto: string
  cliente: string
  valor: number
  quando: string
  canal: string
}

export interface TelaFireDados {
  mes: MesFire
  aneis: InfoAnel[]
  periodo: PeriodoFire
  aoVivo: AoVivoFire[]
}

function primeiroDoMes(dia: string): string {
  return `${dia.slice(0, 8)}01`
}

function diasDoMes(dia: string): string[] {
  const [a, m] = dia.split('-').map(Number)
  const n = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${dia.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)
}

function mesAnterior(dia: string): string {
  const [a, m] = dia.split('-').map(Number)
  const am = m === 1 ? 12 : m - 1
  const aa = m === 1 ? a - 1 : a
  return `${aa}-${String(am).padStart(2, '0')}-01`
}

const pct = (v: number) => `${Math.round(v * 100)}%`

export function montarFire({ todas, taxas, custos, metaCentavos, periodo, agora }: {
  todas: VendaCentral[]
  taxas: Taxas
  custos: Custo[]
  metaCentavos: number | null
  periodo: Periodo
  agora: Date
}): TelaFireDados {
  // ── O mês corrente (anéis, gráfico do mês) ──
  const hoje = diaSP(agora)
  const ini = primeiroDoMes(hoje)
  const dias = diasDoMes(hoje)
  const diaN = Number(hoje.slice(8, 10))
  const amanha = somarDias(hoje, 1)
  const pagasMes = pagasEntre(todas, meiaNoiteSP(ini), meiaNoiteSP(amanha))
  const porDia = new Map<string, number>()
  for (const v of pagasMes) {
    const d = diaSP(new Date(v.data))
    porDia.set(d, (porDia.get(d) ?? 0) + v.valorCentavos)
  }
  const porDiaSerie = dias.slice(0, diaN).map((d) => r$(porDia.get(d) ?? 0))
  let soma = 0
  const curva = porDiaSerie.map((v) => (soma += v))
  const faturamento = soma
  const hojeR = r$(porDia.get(hoje) ?? 0)
  const vendasHoje = pagasMes.filter((v) => diaSP(new Date(v.data)) === hoje).length

  const iniAnt = mesAnterior(hoje)
  const passadoInteiro = r$(pagasEntre(todas, meiaNoiteSP(iniAnt), meiaNoiteSP(ini)).reduce((s, v) => s + v.valorCentavos, 0))
  const intMes = intervaloDoPeriodo('mes', agora)
  const pontoAnterior = intMes.anterior
    ? r$(pagasEntre(todas, intMes.anterior.inicio, intMes.anterior.fim).reduce((s, v) => s + v.valorCentavos, 0))
    : 0
  const delta = variacao(faturamento, pontoAnterior)

  const meta = metaCentavos && metaCentavos > 0 ? r$(metaCentavos) : null
  const alvo = meta ?? (passadoInteiro > 0 ? passadoInteiro : null)
  const alvoTipo: MesFire['alvoTipo'] = meta ? 'meta' : alvo ? 'mes-passado' : null
  const diasRestantes = dias.length - diaN + 1
  const falta = alvo ? Math.max(0, alvo - faturamento) : 0
  const porDiaFalta = alvo && diasRestantes > 0 ? falta / diasRestantes : 0
  const previsao = diaN >= 3 && faturamento > 0 ? (faturamento / diaN) * dias.length : null
  const reta = alvo ? dias.map((_, i) => (alvo * (i + 1)) / dias.length) : []
  const lucroMes = resumirLucro(todas, intMes, {}, taxas, custos, agora)

  const mes: MesFire = {
    nome: MESES[Number(hoje.slice(5, 7)) - 1],
    dias,
    curva,
    reta,
    faturamento,
    vendas: pagasMes.length,
    hoje: hojeR,
    vendasHoje,
    meta,
    alvo,
    alvoTipo,
    falta,
    porDia: porDiaFalta,
    diasRestantes,
    previsao,
    delta,
    lucro: r$(lucroMes.lucroCentavos),
    margemPct: lucroMes.margemPct,
    porDiaSerie,
  }

  // ── Os três anéis ──
  const mediaDiaria30 = r$(pagasEntre(todas, meiaNoiteSP(somarDias(hoje, -30)), meiaNoiteSP(hoje)).reduce((s, v) => s + v.valorCentavos, 0)) / 30
  const alvoDia = alvo ? alvo / dias.length : mediaDiaria30
  const aneis: InfoAnel[] = [
    {
      rotulo: alvoTipo === 'meta' ? 'Meta do mês' : 'Mês',
      fracao: alvo ? faturamento / alvo : 0,
      texto: alvo ? pct(faturamento / alvo) : '—',
      detalhe: alvoTipo === 'meta' ? 'da meta' : alvoTipo === 'mes-passado' ? 'do mês passado' : 'sem meta',
    },
    {
      rotulo: 'Hoje',
      fracao: alvoDia > 0 ? hojeR / alvoDia : 0,
      texto: alvoDia > 0 ? pct(hojeR / alvoDia) : `${vendasHoje}`,
      detalhe: alvoDia > 0 ? `do ritmo de R$ ${Math.round(alvoDia).toLocaleString('pt-BR')}/dia` : vendasHoje === 1 ? 'venda' : 'vendas',
    },
    {
      rotulo: 'Margem',
      fracao: Math.max(0, (lucroMes.margemPct ?? 0) / 100),
      texto: lucroMes.margemPct == null ? '—' : `${lucroMes.margemPct}%`,
      detalhe: 'lucro líquido',
    },
  ]

  // ── O período escolhido (cartões, barras, produtos e canais) ──
  const int = intervaloDoPeriodo(periodo, agora)
  const r = resumir(todas, int, {}, agora)
  const l = resumirLucro(todas, int, {}, taxas, custos, agora)
  const fat = r.faturamentoCentavos || 1
  const periodoDados: PeriodoFire = {
    id: int.periodo,
    rotulo: int.rotulo,
    rotuloAnterior: int.anterior?.rotulo ?? null,
    faturamento: r$(r.faturamentoCentavos),
    vendas: r.vendas,
    ticket: r$(r.ticketCentavos),
    lucro: r$(l.lucroCentavos),
    margemPct: l.margemPct,
    taxas: r$(l.taxasCentavos),
    custos: l.custos ? r$(l.custos.totalCentavos) : null,
    pendentes: { vendas: r.pendentes.vendas, total: r$(r.pendentes.totalCentavos) },
    reembolsos: { vendas: r.reembolsos.vendas, total: r$(r.reembolsos.totalCentavos) },
    deltaFaturamento: r.anterior ? variacao(r.faturamentoCentavos, r.anterior.faturamentoCentavos) : null,
    deltaVendas: r.anterior ? variacao(r.vendas, r.anterior.vendas) : null,
    deltaLucro: l.anterior ? variacao(l.lucroCentavos, l.anterior.lucroCentavos) : null,
    granularidade: r.granularidade,
    serie: r.serie.map((p) => ({ chave: p.chave, rotulo: p.rotulo, valor: r$(p.totalCentavos), vendas: p.vendas })),
    porProduto: r.porProduto.slice(0, 6).map((g) => ({ nome: g.nome, vendas: g.vendas, valor: r$(g.totalCentavos), pct: g.totalCentavos / fat })),
    porCanal: r.porCanal.map((g) => ({ nome: NOME_CANAL[g.canal] ?? g.nome, canal: g.canal, vendas: g.vendas, valor: r$(g.totalCentavos), pct: g.totalCentavos / fat })),
  }

  const aoVivo: AoVivoFire[] = ultimasPagas(todas, {}, 8).map((v) => ({
    id: v.id,
    produto: v.produto,
    cliente: v.cliente,
    valor: r$(v.valorCentavos),
    quando: v.data,
    canal: NOME_CANAL[v.canal] ?? v.canal,
  }))

  return { mes, aneis, periodo: periodoDados, aoVivo }
}
