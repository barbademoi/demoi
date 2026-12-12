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
  /** O que o BarberMeta faz com estes números (com o ganho estimado por mês quando dá para calcular). */
  conquistas: Conquista[]
  /** Soma dos ganhos estimados por mês. */
  potencialMes: number
}

export type AppConquista = 'barbermeta' | 'tarefix' | 'extrafix'

export interface Conquista {
  chave: 'metas' | 'produto' | 'clientes' | 'clube' | 'gerente' | 'rotina'
  apps: AppConquista[]
  titulo: string
  /** O que a ferramenta faz. */
  como: string
  /** O resultado com os números do relatório. */
  resultado: string
  ganhoMes: number | null
}

/** Produto por atendimento que serve de alvo (uma pomada de ~R$ 50 a cada 10 clientes). */
export const ALVO_PRODUTO = 5
/** Parte dos clientes de uma vez só que se supõe voltar com o lembrete. */
export const VOLTA_CLIENTES = 0.1

/** Multiplica o valor do período para um mês de 26 dias de trabalho. */
export function fatorMes(dias: number): number {
  if (dias <= 0 || (dias >= 20 && dias <= 31)) return 1
  return 26 / dias
}

const dezena = (v: number) => Math.round(v / 10) * 10

export function conquistasDoRaio(r: Omit<RaioX, 'conquistas' | 'potencialMes'>): { conquistas: Conquista[]; potencialMes: number } {
  const t = r.total
  const f = fatorMes(r.dias)
  const lista: Conquista[] = []

  const gTicket = dezena(r.mesa.ticket * f)
  lista.push({
    chave: 'metas',
    apps: ['barbermeta'],
    titulo: 'Metas e ranking no celular de cada barbeiro',
    como: 'Cada um vê o bronze, a prata e o ouro do mês, quanto falta por dia e a posição no ranking. Quem está atrás sabe na hora, sem você precisar cobrar.',
    resultado: gTicket >= 50
      ? `Levar quem está abaixo para o ticket de serviço da equipe: +${reais(gTicket)} por mês.`
      : 'O ticket da equipe já está parelho: as metas seguram o ritmo e puxam todo mundo para a prata e o ouro.',
    ganhoMes: gTicket >= 50 ? gTicket : null,
  })

  if (t.atendimentos > 0) {
    const porAt = t.produtos / t.atendimentos
    // O maior de dois caminhos: a equipe toda chegar a R$ 5 por atendimento,
    // ou quem vende menos chegar à média da equipe (sem somar os dois).
    const gAlvo = porAt < ALVO_PRODUTO ? (ALVO_PRODUTO - porAt) * t.atendimentos : 0
    const peloAlvo = gAlvo >= r.mesa.produto && porAt < ALVO_PRODUTO * 0.9
    const g = dezena(Math.max(gAlvo, r.mesa.produto) * f)
    lista.push({
      chave: 'produto',
      apps: ['barbermeta', 'extrafix'],
      titulo: 'Campanha de pontos e venda de produto',
      como: 'Pontos por produto e extra vendido, prêmio no fim do mês e cada venda aparecendo no celular do barbeiro na hora.',
      resultado: g < 50
        ? `A equipe já vende ${reais(porAt)} de produto por atendimento: a campanha mantém esse ritmo.`
        : peloAlvo
          ? `Hoje são ${reais(porAt)} de produto por atendimento. Chegando a ${reais(ALVO_PRODUTO)} (uma pomada a cada 10 clientes): +${reais(g)} por mês.`
          : `Quem vende menos chegar à média da equipe, de ${reais(porAt)} de produto por atendimento: +${reais(g)} por mês.`,
      ganhoMes: g >= 50 ? g : null,
    })
  }

  if (t.clientes != null && t.voltaram != null && r.dias >= 20 && t.ticket) {
    const umaVez = Math.max(0, t.clientes - t.voltaram)
    const g = dezena(umaVez * VOLTA_CLIENTES * t.ticket * f)
    lista.push({
      chave: 'clientes',
      apps: ['barbermeta'],
      titulo: 'Clientes que sumiram de volta na cadeira',
      como: 'Cada barbeiro recebe a lista dos clientes dele que estão passando do tempo de voltar, com a mensagem pronta para o WhatsApp.',
      resultado: `${umaVez} clientes vieram só uma vez no período. Se 1 em cada 10 voltar: +${reais(g)} por mês.`,
      ganhoMes: g >= 50 ? g : null,
    })
  } else {
    lista.push({
      chave: 'clientes',
      apps: ['barbermeta'],
      titulo: 'Clientes que sumiram de volta na cadeira',
      como: 'Cada barbeiro recebe a lista dos clientes dele que estão passando do tempo de voltar, com a mensagem pronta para o WhatsApp.',
      resultado: 'Com o relatório de atendimentos de um mês inteiro (com o nome do cliente), o BarberMeta mostra quantos são e quanto vale trazer de volta.',
      ganhoMes: null,
    })
  }

  lista.push({
    chave: 'clube',
    apps: ['barbermeta'],
    titulo: 'Clube de assinatura que cresce',
    como: 'Mostra quem gasta avulso mais do que o plano custa e entrega a oferta pronta ao barbeiro no dia do horário. E avisa quem está para cancelar.',
    resultado: t.voltaram
      ? `${t.voltaram} clientes vieram 2 vezes ou mais no período: são os primeiros candidatos ao clube.`
      : t.clube > 0 && t.atendimentos > 0
        ? `${pct((t.clube / t.atendimentos) * 100)} dos atendimentos já são do clube: o BarberMeta cuida para ninguém sair.`
        : 'Sem clube no relatório: o BarberMeta ajuda a montar os planos e a vender para quem já vem sempre.',
    ganhoMes: null,
  })

  lista.push({
    chave: 'gerente',
    apps: ['barbermeta'],
    titulo: 'Um gerente que avisa antes do mês acabar',
    como: 'Todo dia de manhã: quanto falta para a meta, quem está atrás e o que fazer hoje. No começo do mês, as metas e a campanha já prontas para você aprovar com um toque.',
    resultado: `Com ${r.barbeiros.length} ${r.barbeiros.length === 1 ? 'barbeiro' : 'barbeiros'}, é o acompanhamento que hoje depende só de você.`,
    ganhoMes: null,
  })

  lista.push({
    chave: 'rotina',
    apps: ['tarefix'],
    titulo: 'Rotina da equipe no automático',
    como: 'Abertura, limpeza, estoque e as tarefas de cada um com lembrete no celular, e o que ficou para trás aparece no seu painel.',
    resultado: 'Menos cobrança no dia a dia e nada esquecido quando você não está.',
    ganhoMes: null,
  })

  const potencialMes = lista.reduce((s, c) => s + (c.ganhoMes ?? 0), 0)
  return { conquistas: lista, potencialMes }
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

  const base = {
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
  return { ...base, ...conquistasDoRaio(base) }
}
