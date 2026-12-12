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
import type { NomeIcone } from '@/components/bm2/Icone'
import type { LinhaLida, TipoItem } from './arquivoReceita'
import type { TotalParte } from './arquivoPartes'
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
    /** De quantos em quantos dias o cliente que volta costuma voltar (mediana; null com poucos dados). */
    intervalo?: number | null
  }
  /** Com vários relatórios: os números de cada um, em ordem (para a média e a comparação). */
  relatorios?: { periodo: string; dias: number; faturamento: number; atendimentos: number; ticket: number | null }[]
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

export interface Conquista {
  chave: 'metas' | 'produto' | 'gerente' | 'dinheiro' | 'rotina'
  /** Ícone da ferramenta do BarberMeta. */
  icone: NomeIcone
  /** O que o dono ganha, numa frase. */
  titulo: string
  /** Como é hoje, sem a ferramenta. */
  dor: string
  /** O que a ferramenta faz, em passos concretos. */
  faz: string[]
  /** O resultado com os números do relatório. */
  resultado: string
  ganhoMes: number | null
}

/** Produto por atendimento que serve de alvo (uma pomada de ~R$ 50 a cada 10 clientes). */
export const ALVO_PRODUTO = 5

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
  const nBarbeiros = r.barbeiros.length

  const gTicket = dezena(r.mesa.ticket * f)
  lista.push({
    chave: 'metas',
    icone: 'trofeu',
    titulo: 'Sua equipe correndo atrás da meta sem você precisar cobrar',
    dor: 'Sem o número na mão, o barbeiro só descobre que o mês foi fraco quando ele já acabou.',
    faz: [
      'Cada barbeiro vê no celular a meta do mês em bronze, prata e ouro e quanto falta por dia.',
      'O ranking da equipe se atualiza a cada lançamento: quem está atrás vê na hora e acelera sozinho.',
      'Você define o bônus de cada faixa, e todo mundo sabe o que está em jogo.',
    ],
    resultado: gTicket >= 50
      ? `Quem está abaixo chegando ao ticket de serviço da equipe: +${reais(gTicket)} por mês.`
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
      icone: 'foguete',
      titulo: 'Cada cliente saindo com um extra ou um produto',
      dor: 'Na correria, o barbeiro esquece de oferecer, e a pomada fica parada na prateleira.',
      faz: [
        'De hora em hora, o celular do barbeiro lembra o que oferecer, com a frase pronta.',
        'Vendeu, tocou em "vendi": comemora na tela e os pontos da campanha sobem sozinhos.',
        'Cada venda chega no seu celular na hora, e o relatório do seu sistema confere se tudo bate.',
      ],
      resultado: g < 50
        ? `A equipe já vende ${reais(porAt)} de produto por atendimento: a campanha mantém esse ritmo.`
        : peloAlvo
          ? `Hoje são ${reais(porAt)} de produto por atendimento. Chegando a ${reais(ALVO_PRODUTO)} (uma pomada a cada 10 clientes): +${reais(g)} por mês.`
          : `Quem vende menos chegar à média da equipe, de ${reais(porAt)} de produto por atendimento: +${reais(g)} por mês.`,
      ganhoMes: g >= 50 ? g : null,
    })
  }

  lista.push({
    chave: 'gerente',
    icone: 'brilho',
    titulo: 'Um gerente trabalhando por você todo dia',
    dor: 'É você que precisa olhar os números, lembrar de cobrar e pensar na campanha do mês.',
    faz: [
      'Toda manhã: quanto falta para a meta, quem está atrás e o que fazer hoje.',
      'No começo do mês, as metas e a campanha de pontos chegam prontas: você aprova com um toque.',
      'Antes de cada data forte, como Dia dos Pais e Natal, a campanha já vem montada.',
    ],
    resultado: nBarbeiros > 1
      ? `Com ${nBarbeiros} barbeiros, o acompanhamento diário deixa de depender só de você.`
      : 'O acompanhamento diário deixa de depender só de você.',
    ganhoMes: null,
  })

  lista.push({
    chave: 'dinheiro',
    icone: 'dinheiro',
    titulo: 'Saber quanto sobra de verdade no fim do mês',
    dor: 'Faturar bem não quer dizer lucrar: sem controle, o dinheiro some entre contas, vales e caixa.',
    faz: [
      'Contas a pagar e a receber, vales e caixa no mesmo lugar das metas.',
      'Um aviso no dia em que as contas do mês ficaram pagas: dali em diante é lucro.',
      'Diga quanto quer tirar no mês, e o BarberMeta mostra o faturamento e a meta de cada barbeiro para chegar lá.',
    ],
    resultado: r.mesa.total > 0
      ? `E todo mês o BarberMeta mostra quanto ficou na mesa, como os ${reais(r.mesa.total)} deste relatório.`
      : 'E todo mês o BarberMeta mostra onde está o dinheiro que não entrou.',
    ganhoMes: null,
  })

  lista.push({
    chave: 'rotina',
    icone: 'missao',
    titulo: 'A barbearia no padrão, com você lá ou não',
    dor: 'Abertura atrasada, limpeza esquecida, estoque que acaba sem ninguém avisar.',
    faz: [
      'Cada um recebe as tarefas no celular, com horário e lembrete.',
      'Prova com foto: você vê quem cumpriu sem precisar estar lá.',
      'O que ficou para trás aparece no seu painel.',
    ],
    resultado: 'Menos cobrança no dia a dia e a barbearia funcionando até no seu dia de folga.',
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

export const NAO_CLIENTE = /^(consumidor|cliente|avulso|nao informado|sem nome|-|\s*)$/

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

/** O que um relatório soma para um barbeiro (já com o quadro de resumo, se houver). */
interface SomaBarbeiro {
  nome: string
  servicos: number
  produtos: number
  assinaturas: number
  faturamento: number
  atendimentos: number
  /** Atendimentos pagos (sem a visita do clube, quando o relatório não tem a receita do clube). */
  pagos: number
  clube: number
}

/** O quadro de resumo por profissional (só o que o raio-x usa). */
export interface ResumoRaio {
  totais: Array<Pick<TotalParte, 'nome' | 'faturamento' | 'atendimentos'> & Partial<Pick<TotalParte, 'bruto' | 'servicos' | 'produtos' | 'assinaturas'>>>
}

/** Um relatório lido, pronto para entrar no raio-x (sozinho ou junto com outros). */
export interface ParteRaio {
  por: Map<string, SomaBarbeiro>
  datas: Set<string>
  /** Visita de cliente ("data|hora|cliente") → cliente normalizado. */
  visitas: Map<string, string>
  periodo: string
  /** Dias de trabalho do relatório: os dias com movimento, ou (só com o quadro de resumo) estimados pelo período. */
  dias: number
}

/** Soma um relatório por barbeiro. O quadro de resumo, quando há, vale mais que a soma das linhas. */
export function acumularRaio(linhas: LinhaLida[], opts: { periodo?: string; resumo?: ResumoRaio | null } = {}): ParteRaio {
  type Acc = { nome: string; servicos: number; produtos: number; assinaturas: number; visitas: Set<string>; linhasServico: number; clube: number }
  const acc = new Map<string, Acc>()
  const datas = new Set<string>()
  const visitas = new Map<string, string>()
  for (const l of linhas) {
    if (!l.prof || l.valor < 0) continue
    // O cabeçalho "Serviço" marca tudo como serviço; o nome que diz produto
    // ou assinatura (pomada, clube...) vale mais.
    const peloNome = tipoPeloNome(l.item)
    const tipo = l.tipo === 'servico' && peloNome !== 'servico' ? peloNome : l.tipo ?? peloNome
    if (tipo === 'ignorar') continue
    const chave = normalizar(l.prof)
    const a = acc.get(chave) ?? { nome: l.prof.trim(), servicos: 0, produtos: 0, assinaturas: 0, visitas: new Set<string>(), linhasServico: 0, clube: 0 }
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
    if (cliente && !NAO_CLIENTE.test(nc)) visitas.set(`${l.data}|${l.visita}`, nc)
    acc.set(chave, a)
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
    if (!acc.has(normalizar(t.nome))) {
      acc.set(normalizar(t.nome), { nome: t.nome.trim(), servicos: 0, produtos: 0, assinaturas: 0, visitas: new Set(), linhasServico: 0, clube: 0 })
    }
  }

  const por = new Map<string, SomaBarbeiro>()
  acc.forEach((a, chave) => {
    const q = doResumo.get(chave)
    const servicos = q?.servicos ?? a.servicos
    const produtos = q?.produtos ?? a.produtos
    const assinaturas = q?.assinaturas ?? a.assinaturas
    const faturamento = q?.bruto ?? servicos + produtos + assinaturas
    const atendimentos = q?.atendimentos ?? (a.visitas.size || a.linhasServico)
    if (faturamento <= 0 && atendimentos <= 0) return
    // Atendimentos pagos (para o ticket de serviço da mesa): sem o quadro e
    // sem receita de assinatura, a visita do clube (R$ 0) puxaria o ticket
    // para baixo de quem atende mais assinante.
    const pagos = !q && assinaturas <= 0 ? Math.max(0, atendimentos - a.clube) : atendimentos
    por.set(chave, { nome: a.nome, servicos, produtos, assinaturas, faturamento, atendimentos, pagos, clube: a.clube })
  })
  const periodo = opts.periodo || periodoDasDatas(datas)
  return { por, datas, visitas, periodo, dias: datas.size || diasDoPeriodo(periodo) }
}

/** "01/09/2026 a 30/09/2026" → dias de trabalho (26 a cada 30 corridos). */
function diasDoPeriodo(periodo: string): number {
  const m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}).*?(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(periodo)
  if (!m) return 0
  const ano = (a: string) => (a.length === 2 ? 2000 + Number(a) : Number(a))
  const ini = Date.UTC(ano(m[3]), Number(m[2]) - 1, Number(m[1]))
  const fim = Date.UTC(ano(m[6]), Number(m[5]) - 1, Number(m[4]))
  const corridos = Math.round((fim - ini) / 86_400_000) + 1
  return corridos > 0 && corridos < 400 ? Math.round((corridos * 26) / 30) : 0
}

/** Primeira data do relatório, para pôr os relatórios em ordem. */
function inicioDa(p: ParteRaio, anoPadrao: number): number {
  let menor = Infinity
  p.datas.forEach((d) => { menor = Math.min(menor, chaveData(d, anoPadrao)) })
  if (menor < Infinity) return menor
  const m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(p.periodo)
  return m ? chaveData(`${m[1]}/${m[2]}/${m[3]}`, anoPadrao) : 0
}

/**
 * De quantos em quantos dias o cliente volta: a mediana, entre os clientes
 * com 2 visitas ou mais, do intervalo de cada um. Precisa de uns 10 clientes
 * que voltaram; senão, null.
 */
function intervaloDeVolta(visitas: Map<string, string>, anoPadrao: number): number | null {
  const dias = new Map<string, Set<number>>()
  visitas.forEach((c, v) => {
    const k = chaveData(v.split('|')[0], anoPadrao)
    const dia = Math.round(Date.UTC(Math.floor(k / 10000), Math.floor(k / 100) % 100 - 1, k % 100) / 86_400_000)
    if (!Number.isFinite(dia)) return
    const s = dias.get(c) ?? new Set<number>()
    s.add(dia)
    dias.set(c, s)
  })
  const mediana = (xs: number[]) => {
    const o = xs.slice().sort((a, b) => a - b)
    const m = Math.floor(o.length / 2)
    return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
  }
  const porCliente: number[] = []
  dias.forEach((s) => {
    const o = Array.from(s).sort((a, b) => a - b)
    if (o.length < 2) return
    const gaps: number[] = []
    for (let i = 1; i < o.length; i++) gaps.push(o[i] - o[i - 1])
    porCliente.push(mediana(gaps))
  })
  if (porCliente.length < 10) return null
  return Math.round(mediana(porCliente))
}

/** O período de vários relatórios: do começo do primeiro ao fim do último. */
function juntarPeriodos(partes: ParteRaio[]): string {
  const ps = partes.map((p) => p.periodo).filter(Boolean)
  if (ps.length === 0) return ''
  const ini = ps[0].split(/\s+a\s+/)[0]
  const fimP = ps[ps.length - 1].split(/\s+a\s+/)
  return `${ini} a ${fimP[fimP.length - 1]}`
}

/** "DD/MM/AAAA" → número para ordenar (sem ano, usa o ano dado). */
function chaveData(d: string, anoPadrao: number): number {
  const [dd, mm, aa] = d.split('/').map((x) => Number(x))
  const ano = !aa ? anoPadrao : aa < 100 ? 2000 + aa : aa
  return ano * 10000 + (mm || 0) * 100 + (dd || 0)
}

export function montarRaioX(linhas: LinhaLida[], opts: { periodo?: string; resumo?: ResumoRaio | null } = {}): RaioX | null {
  return fecharRaio([acumularRaio(linhas, opts)])
}

/**
 * Junta vários relatórios (ex.: 3 meses) num raio-x só. Cada relatório soma
 * por barbeiro com o próprio quadro de resumo; depois os relatórios somam
 * entre si. Os ganhos por mês saem da média (`fatorMes`).
 */
export function juntarRaioX(partes: ParteRaio[]): RaioX | null {
  return fecharRaio(partes)
}

function fecharRaio(entrada: ParteRaio[]): RaioX | null {
  const ano = new Date().getUTCFullYear()
  const partes = entrada.slice().sort((a, b) => inicioDa(a, ano) - inicioDa(b, ano))
  const por = new Map<string, SomaBarbeiro>()
  const datas = new Set<string>()
  const visitas = new Map<string, string>()
  for (const p of partes) {
    p.por.forEach((b, chave) => {
      const a = por.get(chave)
      if (!a) { por.set(chave, { ...b }); return }
      a.servicos += b.servicos
      a.produtos += b.produtos
      a.assinaturas += b.assinaturas
      a.faturamento += b.faturamento
      a.atendimentos += b.atendimentos
      a.pagos += b.pagos
      a.clube += b.clube
    })
    p.datas.forEach((d) => datas.add(d))
    p.visitas.forEach((c, v) => visitas.set(v, c))
  }
  const clientes = new Map<string, number>()
  visitas.forEach((c) => clientes.set(c, (clientes.get(c) ?? 0) + 1))
  const intervalo = intervaloDeVolta(visitas, ano)

  const barbeiros: BarbeiroRaio[] = []
  const pagos = new Map<string, number>()
  por.forEach((a) => {
    if (a.faturamento <= 0 && a.atendimentos <= 0) return
    pagos.set(a.nome, a.pagos)
    barbeiros.push({
      nome: a.nome,
      faturamento: r2(a.faturamento),
      servicos: r2(a.servicos),
      produtos: r2(a.produtos),
      assinaturas: r2(a.assinaturas),
      atendimentos: a.atendimentos,
      ticket: a.atendimentos > 0 ? r2(a.faturamento / a.atendimentos) : null,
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

  const varios = partes.length > 1
  const relatorios = varios
    ? partes.map((p) => {
        let f = 0
        let a = 0
        p.por.forEach((b) => { f += b.faturamento; a += b.atendimentos })
        return { periodo: p.periodo, dias: p.dias, faturamento: r2(f), atendimentos: a, ticket: a > 0 ? r2(f / a) : null }
      })
    : undefined
  if (relatorios && relatorios.length >= 2) {
    const prim = relatorios[0]
    const ult = relatorios[relatorios.length - 1]
    // Compara a média por dia, para um mês curto não parecer queda.
    const mPrim = prim.dias > 0 ? prim.faturamento / prim.dias : 0
    const mUlt = ult.dias > 0 ? ult.faturamento / ult.dias : 0
    if (mPrim > 0 && mUlt > 0) {
      const v = ((mUlt - mPrim) / mPrim) * 100
      if (Math.abs(v) >= 5) {
        sinais.unshift(v > 0
          ? `O faturamento por dia subiu ${pct(v)} do primeiro para o último relatório.`
          : `O faturamento por dia caiu ${pct(-v)} do primeiro para o último relatório. Vale olhar o que mudou.`)
      }
    }
  }
  if (intervalo) sinais.push(`Quem volta, volta em média a cada ${intervalo} dias.`)
  const base = {
    periodo: varios ? juntarPeriodos(partes) : partes[0]?.periodo ?? '',
    dias: varios ? partes.reduce((s, p) => s + p.dias, 0) : datas.size,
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
      intervalo,
    },
    ...(relatorios ? { relatorios } : {}),
    mesa: {
      ticket: porTicket,
      produto: porProduto,
      total: porTicket + porProduto,
      linhas: mesaLinhas.slice(0, 6).map((x) => x.t),
    },
    sinais: sinais.slice(0, 5),
  }
  return { ...base, ...conquistasDoRaio(base) }
}
