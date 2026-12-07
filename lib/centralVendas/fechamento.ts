/**
 * Demôi Fire · fechamento diário (regras puras, sem banco).
 * Às 8h chega no celular o resumo de ontem: faturamento, lucro, o mais
 * vendido, a comparação com o mesmo dia da semana passada, cliques nos links
 * e os pedidos que ficaram abertos.
 */

import { diaSP, meiaNoiteSP, reaisCurto, somarDias, type VendaCentral } from './regras'
import { resumirLucro, type Custo, type Taxas } from './lucro'

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

export interface Fechamento {
  /** AAAA-MM-DD (o dia fechado, horário de Brasília) */
  dia: string
  diaSemana: string
  vendas: number
  brutoCentavos: number
  lucroCentavos: number
  /** o mesmo dia da semana anterior */
  semanaPassada: { vendas: number; brutoCentavos: number }
  melhorProduto: { nome: string; vendas: number; centavos: number } | null
  reembolsos: { vendas: number; centavos: number }
  /** pedidos do checkout criados no dia e não pagos */
  abertos: number
  links: { cliques: number; vendas: number; melhor: { nome: string; cliques: number } | null } | null
}

/** O dia a fechar: ontem, no horário de Brasília. */
export function diaDoFechamento(agora: Date): string {
  return somarDias(diaSP(agora), -1)
}

function doDia(v: VendaCentral, dia: string): boolean {
  return diaSP(new Date(v.data)) === dia
}

export function montarFechamento(
  todas: VendaCentral[],
  taxas: Taxas,
  custos: Custo[],
  dia: string,
  agora: Date,
  links: Fechamento['links'] = null,
): Fechamento {
  const pagas = todas.filter((v) => v.status === 'pago' && doDia(v, dia))
  const bruto = pagas.reduce((s, v) => s + v.valorCentavos, 0)
  const inicio = meiaNoiteSP(dia)
  const fim = meiaNoiteSP(somarDias(dia, 1))
  const lucro = resumirLucro(todas, { periodo: 'personalizado', inicio, fim, de: dia, ate: dia, rotulo: dia, anterior: null }, {}, taxas, custos, agora)

  const semana = somarDias(dia, -7)
  const pagasSemana = todas.filter((v) => v.status === 'pago' && doDia(v, semana))

  const porProduto = new Map<string, { nome: string; vendas: number; centavos: number }>()
  for (const v of pagas) {
    const g = porProduto.get(v.produto) ?? { nome: v.produto, vendas: 0, centavos: 0 }
    g.vendas++
    g.centavos += v.valorCentavos
    porProduto.set(v.produto, g)
  }
  const melhorProduto = Array.from(porProduto.values()).sort((a, b) => b.centavos - a.centavos || b.vendas - a.vendas)[0] ?? null
  const reemb = todas.filter((v) => v.status === 'reembolsado' && doDia(v, dia))

  return {
    dia,
    diaSemana: DIAS_SEMANA[new Date(`${dia}T12:00:00-03:00`).getUTCDay()],
    vendas: pagas.length,
    brutoCentavos: bruto,
    lucroCentavos: lucro.lucroCentavos,
    semanaPassada: { vendas: pagasSemana.length, brutoCentavos: pagasSemana.reduce((s, v) => s + v.valorCentavos, 0) },
    melhorProduto,
    reembolsos: { vendas: reemb.length, centavos: reemb.reduce((s, v) => s + v.valorCentavos, 0) },
    abertos: todas.filter((v) => v.canal === 'checkout' && v.status === 'pendente' && doDia(v, dia)).length,
    links,
  }
}

/** "segunda passada", "sábado passado" */
function passado(diaSemana: string): string {
  const masculino = diaSemana === 'sábado' || diaSemana === 'domingo'
  return `${diaSemana} passad${masculino ? 'o' : 'a'}`
}

function comparacao(f: Fechamento): string | null {
  const a = f.semanaPassada.brutoCentavos
  const ref = passado(f.diaSemana)
  if (a <= 0) return f.brutoCentavos > 0 ? `${ref} não teve venda` : null
  const pct = Math.round(((f.brutoCentavos - a) / a) * 100)
  if (pct === 0) return `igual ${ref.endsWith('o') ? 'ao' : 'à'} ${ref}`
  return `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% vs. ${ref}`
}

/** O texto do aviso: o título é o número do dia; o corpo, o resto em uma linha. */
export function textoDoFechamento(f: Fechamento): { titulo: string; corpo: string } {
  const [, m, d] = f.dia.split('-')
  const quando = `${f.diaSemana}, ${d}/${m}`
  const partes: string[] = []
  let titulo: string
  if (f.vendas > 0) {
    titulo = `🔥 Ontem: ${reaisCurto(f.brutoCentavos)} em ${f.vendas} ${f.vendas === 1 ? 'venda' : 'vendas'}`
    partes.push(`Lucro ${f.lucroCentavos < 0 ? '−' : ''}${reaisCurto(Math.abs(f.lucroCentavos))}`)
    const c = comparacao(f)
    if (c) partes.push(c)
    if (f.melhorProduto && f.vendas > 1) partes.push(`mais vendido: ${f.melhorProduto.nome} (${f.melhorProduto.vendas})`)
  } else {
    titulo = `Ontem (${quando}): nenhuma venda`
    if (f.semanaPassada.vendas > 0) partes.push(`${passado(f.diaSemana)}: ${reaisCurto(f.semanaPassada.brutoCentavos)}`)
  }
  if (f.links && f.links.cliques > 0) {
    partes.push(`${f.links.cliques} ${f.links.cliques === 1 ? 'clique' : 'cliques'} nos links${f.links.vendas ? `, ${f.links.vendas} ${f.links.vendas === 1 ? 'venda' : 'vendas'}` : ''}`)
  }
  if (f.abertos > 0) partes.push(`${f.abertos} ${f.abertos === 1 ? 'pedido aberto' : 'pedidos abertos'} para recuperar`)
  if (f.reembolsos.vendas > 0) partes.push(`${f.reembolsos.vendas} ${f.reembolsos.vendas === 1 ? 'reembolso' : 'reembolsos'}`)
  const corpo = partes.length ? partes.join(' · ') : 'Dia parado. Bora fazer hoje valer.'
  return { titulo, corpo: f.vendas > 0 ? `${quando} · ${corpo}` : corpo }
}
