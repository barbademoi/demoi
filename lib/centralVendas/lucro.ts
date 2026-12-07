import { diaSP, meiaNoiteSP, pagasEntre, somarDias, type Filtros, type Intervalo, type VendaCentral } from './regras'

/**
 * LUCRO LÍQUIDO DA CENTRAL (regras puras).
 * Faturamento − taxas (de cada venda, pela forma de pagamento) − custos
 * lançados (tráfego, ferramentas, equipe...). A Hotmart já manda o líquido
 * de cada venda; no checkout próprio a taxa sai da tabela de taxas (que o
 * admin ajusta), sobre o preço do pedido (os juros do parcelado são do cliente).
 */

export type Taxas = { pix: number; cartao: number; parcelado: number; manual: number; hotmart: number }
export type TipoTaxa = keyof Taxas

/** InfinitePay (link/checkout): Pix grátis, cartão a partir de 4,20%. Hotmart: 9,9% (só sem o líquido). */
export const TAXAS_PADRAO: Taxas = { pix: 0, cartao: 4.2, parcelado: 4.2, manual: 0, hotmart: 9.9 }

export const ROTULO_TAXA: Record<TipoTaxa, string> = {
  pix: 'Pix (checkout)',
  cartao: 'Cartão à vista (checkout)',
  parcelado: 'Cartão parcelado (checkout)',
  manual: 'Vendas registradas à mão',
  hotmart: 'Hotmart (quando não veio o líquido)',
}

export function taxaValida(v: unknown): number | null {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) && n >= 0 && n <= 50 ? Math.round(n * 100) / 100 : null
}

export function tipoDaTaxa(v: Pick<VendaCentral, 'canal' | 'forma'>): TipoTaxa {
  if (v.canal === 'hotmart') return 'hotmart'
  if (v.canal === 'manual') return 'manual'
  const f = (v.forma ?? '').toLowerCase()
  if (f.startsWith('pix')) return 'pix'
  const parcelas = f.match(/(\d+)\s*x/)
  return parcelas && Number(parcelas[1]) > 1 ? 'parcelado' : 'cartao'
}

/** O que sobra de uma venda paga depois da taxa. */
export function liquidoDaVenda(v: VendaCentral, t: Taxas): number {
  if (v.liquidoCentavos !== null) return Math.max(0, v.liquidoCentavos)
  const base = v.canal === 'checkout' && v.pedidoCentavos ? Math.min(v.pedidoCentavos, v.valorCentavos) : v.valorCentavos
  return Math.max(0, Math.round(base * (1 - t[tipoDaTaxa(v)] / 100)))
}

// ── Custos ──────────────────────────────────────────────────────────────────

export const CATEGORIAS_CUSTO = [
  { id: 'trafego', rotulo: 'Tráfego e anúncios' },
  { id: 'ferramentas', rotulo: 'Ferramentas e apps' },
  { id: 'equipe', rotulo: 'Equipe e freelas' },
  { id: 'comissoes', rotulo: 'Comissões' },
  { id: 'impostos', rotulo: 'Impostos' },
  { id: 'outros', rotulo: 'Outros' },
] as const
export type CategoriaCusto = (typeof CATEGORIAS_CUSTO)[number]['id']
export const ROTULO_CATEGORIA = Object.fromEntries(CATEGORIAS_CUSTO.map((c) => [c.id, c.rotulo])) as Record<CategoriaCusto, string>
export const ehCategoria = (v: unknown): v is CategoriaCusto => CATEGORIAS_CUSTO.some((c) => c.id === v)

export interface Custo {
  id: string
  /** AAAA-MM-DD (o recorrente repete todo mês neste dia) */
  data: string
  descricao: string
  categoria: CategoriaCusto
  valorCentavos: number
  recorrente: boolean
  /** último dia do recorrente (null = sem fim) */
  fim: string | null
  origem: 'manual' | 'meta_ads'
}

const dois = (n: number) => String(n).padStart(2, '0')

/** Os dias (AAAA-MM-DD) em que o custo cai entre `de` (null = desde sempre) e `ate` (inclusivos). */
export function diasDoCusto(c: Pick<Custo, 'data' | 'recorrente' | 'fim'>, de: string | null, ate: string): string[] {
  if (!c.recorrente) return (!de || c.data >= de) && c.data <= ate ? [c.data] : []
  const [a, m, d] = c.data.split('-').map(Number)
  const limite = c.fim && c.fim < ate ? c.fim : ate
  const out: string[] = []
  for (let i = 0; i < 1200; i++) {
    const ano = a + Math.floor((m - 1 + i) / 12)
    const mes = ((m - 1 + i) % 12) + 1
    const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
    const dia = `${ano}-${dois(mes)}-${dois(Math.min(d, ultimoDia))}`
    if (dia > limite) break
    if (!de || dia >= de) out.push(dia)
  }
  return out
}

export interface CustosDoPeriodo {
  totalCentavos: number
  porCategoria: { categoria: CategoriaCusto; rotulo: string; totalCentavos: number }[]
  itens: { custo: Custo; vezes: number; totalCentavos: number }[]
}

/** Custos entre `inicio` (null = desde sempre) e `fim` (exclusivo), nunca depois de hoje. */
export function custosEntre(custos: Custo[], inicio: Date | null, fim: Date, agora: Date): CustosDoPeriodo {
  const amanha = meiaNoiteSP(somarDias(diaSP(agora), 1))
  const ate = diaSP(new Date(Math.min(fim.getTime(), amanha.getTime()) - 1))
  const de = inicio ? diaSP(inicio) : null
  const itens = custos
    .map((custo) => {
      const vezes = diasDoCusto(custo, de, ate).length
      return { custo, vezes, totalCentavos: vezes * custo.valorCentavos }
    })
    .filter((i) => i.vezes > 0)
    .sort((a, b) => b.totalCentavos - a.totalCentavos)
  const porCat = new Map<CategoriaCusto, number>()
  for (const i of itens) porCat.set(i.custo.categoria, (porCat.get(i.custo.categoria) ?? 0) + i.totalCentavos)
  return {
    totalCentavos: itens.reduce((s, i) => s + i.totalCentavos, 0),
    porCategoria: Array.from(porCat.entries())
      .map(([categoria, totalCentavos]) => ({ categoria, rotulo: ROTULO_CATEGORIA[categoria], totalCentavos }))
      .sort((a, b) => b.totalCentavos - a.totalCentavos),
    itens,
  }
}

// ── O resumo do período ─────────────────────────────────────────────────────

export interface Lucro {
  brutoCentavos: number
  taxasCentavos: number
  liquidoVendasCentavos: number
  /** null quando há filtro de produto ou canal (custo não é de um produto) */
  custos: CustosDoPeriodo | null
  lucroCentavos: number
  /** lucro ÷ faturamento, em % (null sem faturamento) */
  margemPct: number | null
  anterior: { lucroCentavos: number; brutoCentavos: number } | null
}

function contas(pagas: VendaCentral[], taxas: Taxas) {
  const bruto = pagas.reduce((s, v) => s + v.valorCentavos, 0)
  const liquido = pagas.reduce((s, v) => s + liquidoDaVenda(v, taxas), 0)
  return { bruto, liquido }
}

export function resumirLucro(todas: VendaCentral[], intervalo: Intervalo, filtros: Filtros, taxas: Taxas, custos: Custo[], agora: Date): Lucro {
  const comCustos = !filtros.produto && !filtros.canal
  const { bruto, liquido } = contas(pagasEntre(todas, intervalo.inicio, intervalo.fim, filtros), taxas)
  const c = comCustos ? custosEntre(custos, intervalo.inicio, intervalo.fim, agora) : null
  const lucro = liquido - (c?.totalCentavos ?? 0)
  let anterior: Lucro['anterior'] = null
  if (intervalo.anterior) {
    const a = contas(pagasEntre(todas, intervalo.anterior.inicio, intervalo.anterior.fim, filtros), taxas)
    const ca = comCustos ? custosEntre(custos, intervalo.anterior.inicio, intervalo.anterior.fim, agora).totalCentavos : 0
    anterior = { lucroCentavos: a.liquido - ca, brutoCentavos: a.bruto }
  }
  return {
    brutoCentavos: bruto,
    taxasCentavos: bruto - liquido,
    liquidoVendasCentavos: liquido,
    custos: c,
    lucroCentavos: lucro,
    margemPct: bruto ? Math.round((lucro / bruto) * 100) : null,
    anterior,
  }
}

/** O formulário de custo: valida e devolve a linha do banco. */
export function validarCusto(d: { data?: string; descricao?: string; categoria?: string; valor?: string; recorrente?: boolean; fim?: string }, hoje: string):
  | { ok: true; linha: { data: string; descricao: string; categoria: CategoriaCusto; valor_centavos: number; recorrente: boolean; fim: string | null } }
  | { ok: false; erro: string } {
  const descricao = String(d.descricao ?? '').trim().replace(/\s+/g, ' ')
  if (!descricao) return { ok: false, erro: 'Diga o que é o custo.' }
  if (descricao.length > 120) return { ok: false, erro: 'Descrição longa demais (até 120 letras).' }
  const data = /^\d{4}-\d{2}-\d{2}$/.test(d.data ?? '') ? (d.data as string) : hoje
  if (isNaN(new Date(`${data}T12:00:00Z`).getTime())) return { ok: false, erro: 'Data inválida.' }
  const categoria = ehCategoria(d.categoria) ? d.categoria : 'outros'
  const centavos = centavosDe(d.valor)
  if (centavos === null || centavos < 1) return { ok: false, erro: 'Valor inválido.' }
  const recorrente = Boolean(d.recorrente)
  const fim = recorrente && /^\d{4}-\d{2}-\d{2}$/.test(d.fim ?? '') ? (d.fim as string) : null
  if (fim && fim < data) return { ok: false, erro: 'O fim tem que ser depois do começo.' }
  return { ok: true, linha: { data, descricao, categoria, valor_centavos: centavos, recorrente, fim } }
}

/** "1.500", "1500,90", "R$ 89,90" → centavos. */
function centavosDe(v: unknown): number | null {
  let s = String(v ?? '').replace(/[R$\s]/g, '')
  if (!s) return null
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '')
  s = s.replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) && n > 0 && n <= 1_000_000 ? Math.round(n * 100) : null
}
