/**
 * BARBERMETA · raio-x grátis (regra pura, sem banco e sem IA).
 *
 * O visitante da página /raio-x sobe o relatório do sistema de gestão e vê,
 * na hora, o que o BarberMeta enxerga: faturamento e ticket de cada barbeiro,
 * o dinheiro que ficou na mesa (ticket e produto abaixo da equipe) e alguns
 * sinais. Nada é guardado: o arquivo é lido na memória e some.
 *
 * Os nomes dos clientes só servem para contar clientes diferentes; nunca
 * saem daqui.
 */
import type { LinhaLida, TipoItem } from './arquivoReceita'
import type { ParteLida } from './arquivoPartes'
import { normalizar } from './arquivoPartes'
import { reais, pct, primeiroNome } from './formato'

export interface BarbeiroRaio {
  nome: string
  faturamento: number
  servicos: number
  produtos: number
  assinaturas: number
  atendimentos: number
  ticket: number | null
}

export interface RaioX {
  periodo: string
  /** Dias com movimento no relatório. */
  dias: number
  barbeiros: BarbeiroRaio[]
  total: {
    faturamento: number
    atendimentos: number
    ticket: number | null
    produtos: number
    assinaturas: number
    /** Visitas do clube (sem valor na linha). */
    clube: number
    /** Clientes diferentes (null quando o relatório não traz o cliente). */
    clientes: number | null
    /** Clientes que vieram 2 vezes ou mais no período. */
    voltaram: number | null
  }
  mesa: {
    ticket: number
    produto: number
    total: number
    linhas: string[]
  }
  sinais: string[]
}

const PRODUTO = /pomada|oleo|shampoo|balm|cera\b|gel\b|perfume|minoxidil|pente|kit|locao|tonico|bebida|cerveja|refri|agua|cafe|bone|camiseta|produto|creme|spray|condicionador|pos[- ]barba/
const ASSINATURA = /clube|assinatura|plano mensal|mensalidade/

/** Sem IA: separa o item pelo nome. */
export function tipoPeloNome(item: string): TipoItem {
  const n = normalizar(item)
  if (ASSINATURA.test(n)) return 'assinatura'
  if (PRODUTO.test(n)) return 'produto'
  return 'servico'
}

const NAO_CLIENTE = /^(consumidor|cliente|avulso|nao informado|sem nome|-|\s*)$/

const r2 = (v: number) => Math.round(v * 100) / 100

/** "01/11 a 26/11/2026" a partir das datas das linhas (dd/mm[/aaaa]). */
export function periodoDasDatas(datas: Set<string>): string {
  const lista = Array.from(datas)
    .map((d) => { const [dd, mm, aa] = d.split('/'); return { d, k: `${aa ?? ''}${mm}${dd}` } })
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0))
  if (!lista.length) return ''
  const ini = lista[0].d
  const fim = lista[lista.length - 1].d
  if (ini === fim) return ini
  return `${ini.split('/').slice(0, 2).join('/')} a ${fim}`
}

export function montarRaioX(linhas: LinhaLida[], opts: { periodo?: string; resumo?: ParteLida | null } = {}): RaioX | null {
  type Acc = { nome: string; servicos: number; produtos: number; assinaturas: number; visitas: Set<string>; linhasServico: number; clube: number }
  const por = new Map<string, Acc>()
  const datas = new Set<string>()
  const clientes = new Map<string, number>()
  const visitasCliente = new Set<string>()
  for (const l of linhas) {
    if (!l.prof || l.valor < 0) continue
    // O cabeçalho "Serviço" marca tudo como serviço; o nome que diz produto
    // ou assinatura (pomada, clube...) vale mais.
    const peloNome = tipoPeloNome(l.item)
    const tipo = l.tipo === 'servico' && peloNome !== 'servico' ? peloNome : l.tipo ?? peloNome
    if (tipo === 'ignorar') continue
    const chave = normalizar(l.prof)
    const a = por.get(chave) ?? { nome: l.prof.trim(), servicos: 0, produtos: 0, assinaturas: 0, visitas: new Set<string>(), linhasServico: 0, clube: 0 }
    if (tipo === 'produto') a.produtos += l.valor
    else if (tipo === 'assinatura') a.assinaturas += l.valor
    else {
      a.servicos += l.valor
      a.linhasServico += 1
    }
    if (l.valor === 0 && tipo !== 'produto') a.clube += 1
    if (l.visita && tipo !== 'produto') a.visitas.add(`${l.data}|${l.visita}`)
    if (l.data) datas.add(l.data)
    const cliente = l.visita.split('|')[1]?.trim() ?? ''
    const nc = normalizar(cliente)
    if (cliente && !NAO_CLIENTE.test(nc)) {
      const v = `${l.data}|${l.visita}`
      if (!visitasCliente.has(v)) {
        visitasCliente.add(v)
        clientes.set(nc, (clientes.get(nc) ?? 0) + 1)
      }
    }
    por.set(chave, a)
  }

  // Quadro de resumo (quando há): o bruto de cada um vale mais que a soma.
  const doResumo = new Map<string, { bruto: number | null; atendimentos: number | null; servicos: number | null; produtos: number | null; assinaturas: number | null }>()
  for (const t of opts.resumo?.totais ?? []) {
    doResumo.set(normalizar(t.nome), {
      bruto: t.bruto ?? t.faturamento ?? null,
      atendimentos: t.atendimentos ?? null,
      servicos: t.servicos ?? null,
      produtos: t.produtos ?? null,
      assinaturas: t.assinaturas ?? null,
    })
    if (!por.has(normalizar(t.nome))) {
      por.set(normalizar(t.nome), { nome: t.nome.trim(), servicos: 0, produtos: 0, assinaturas: 0, visitas: new Set(), linhasServico: 0, clube: 0 })
    }
  }

  const barbeiros: BarbeiroRaio[] = []
  // Atendimentos pagos de cada um (para o ticket de serviço da mesa): sem o
  // quadro e sem receita de assinatura, a visita do clube (R$ 0) puxaria o
  // ticket para baixo de quem atende mais assinante.
  const pagos = new Map<string, number>()
  por.forEach((a, chave) => {
    const q = doResumo.get(chave)
    const servicos = q?.servicos ?? a.servicos
    const produtos = q?.produtos ?? a.produtos
    const assinaturas = q?.assinaturas ?? a.assinaturas
    const faturamento = q?.bruto ?? servicos + produtos + assinaturas
    const atendimentos = q?.atendimentos ?? (a.visitas.size || a.linhasServico)
    if (faturamento <= 0 && atendimentos <= 0) return
    pagos.set(a.nome, !q && assinaturas <= 0 ? Math.max(0, atendimentos - a.clube) : atendimentos)
    barbeiros.push({
      nome: a.nome,
      faturamento: r2(faturamento),
      servicos: r2(servicos),
      produtos: r2(produtos),
      assinaturas: r2(assinaturas),
      atendimentos,
      ticket: atendimentos > 0 ? r2(faturamento / atendimentos) : null,
    })
  })
  if (barbeiros.length === 0) return null
  barbeiros.sort((a, b) => b.faturamento - a.faturamento)

  const fat = barbeiros.reduce((s, b) => s + b.faturamento, 0)
  const at = barbeiros.reduce((s, b) => s + b.atendimentos, 0)
  const prod = barbeiros.reduce((s, b) => s + b.produtos, 0)
  const assin = barbeiros.reduce((s, b) => s + b.assinaturas, 0)
  let clube = 0
  por.forEach((a) => { clube += a.clube })
  const ticketEq = at >= 20 ? fat / at : null

  // Dinheiro na mesa: ticket de serviço (sem produto, para não contar duas
  // vezes) e produto por atendimento abaixo da equipe.
  const mesaLinhas: { v: number; t: string }[] = []
  let porTicket = 0
  let porProduto = 0
  const prodPorAt = at > 0 ? prod / at : 0
  let atPagos = 0
  for (const b of barbeiros) atPagos += pagos.get(b.nome) ?? b.atendimentos
  const servEq = atPagos >= 20 ? (fat - prod) / atPagos : null
  for (const b of barbeiros) {
    if (b.atendimentos < 10 || !b.ticket) continue
    const pg = pagos.get(b.nome) ?? b.atendimentos
    const servB = pg >= 10 ? (b.faturamento - b.produtos) / pg : null
    if (servEq && servB !== null && servB < servEq) {
      const perda = Math.round((servEq - servB) * pg)
      if (perda >= 50) {
        porTicket += perda
        mesaLinhas.push({ v: perda, t: `${primeiroNome(b.nome)}: ticket de serviço de ${reais(servB)} contra ${reais(servEq)} da equipe, em ${pg} atendimentos = ${reais(perda)}` })
      }
    }
    if (prodPorAt > 0) {
      const pb = b.produtos / b.atendimentos
      const perda = Math.round((prodPorAt - pb) * b.atendimentos)
      if (perda >= 50) {
        porProduto += perda
        mesaLinhas.push({ v: perda, t: `${primeiroNome(b.nome)}: ${reais(pb)} de produto por atendimento contra ${reais(prodPorAt)} da equipe = ${reais(perda)}` })
      }
    }
  }
  mesaLinhas.sort((a, b) => b.v - a.v)

  const sinais: string[] = []
  const lider = barbeiros[0]
  if (barbeiros.length >= 3 && fat > 0 && lider.faturamento / fat >= 0.35) {
    sinais.push(`${primeiroNome(lider.nome)} faz ${pct((lider.faturamento / fat) * 100)} do faturamento: se faltar, a casa sente. Vale puxar os outros para perto.`)
  }
  if (fat > 0) {
    const pp = (prod / fat) * 100
    if (prod <= 0) sinais.push('Nenhuma venda de produto no relatório. Cada R$ 5 de produto por atendimento é dinheiro que hoje não entra.')
    else if (pp < 10) sinais.push(`Produto é só ${pct(pp)} do faturamento. Com R$ 5 a mais de produto por atendimento, seriam ${reais(5 * at)} a mais neste período.`)
  }
  if (at > 0 && clube > 0) sinais.push(`${pct((clube / at) * 100)} dos atendimentos são do clube de assinatura.`)
  const nClientes = clientes.size || null
  const voltaram = clientes.size ? Array.from(clientes.values()).filter((n) => n >= 2).length : null
  if (nClientes && voltaram !== null && datas.size >= 20) {
    sinais.push(`${nClientes} clientes diferentes no período; ${voltaram} vieram 2 vezes ou mais.`)
  }

  return {
    periodo: opts.periodo || periodoDasDatas(datas),
    dias: datas.size,
    barbeiros,
    total: {
      faturamento: r2(fat),
      atendimentos: at,
      ticket: ticketEq ? r2(ticketEq) : null,
      produtos: r2(prod),
      assinaturas: r2(assin),
      clube,
      clientes: nClientes,
      voltaram,
    },
    mesa: {
      ticket: porTicket,
      produto: porProduto,
      total: porTicket + porProduto,
      linhas: mesaLinhas.slice(0, 6).map((x) => x.t),
    },
    sinais: sinais.slice(0, 4),
  }
}
