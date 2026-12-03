import { anoMesDe, diaDaSemana, minutosDeHorario } from '@/lib/tarefix/datas'

/** Regras puras do plano de vendas (servem no servidor e no navegador). */

export type ItemPlano = {
  id: string
  empresa_id: string
  colaborador_id: string
  titulo: string
  dica: string | null
  tipo: 'dia' | 'mes'
  dias_semana: number[]
  meta_mes: number | null
  ativo: boolean
  ordem: number
  /** Comissão aproximada por venda (R$); null = não entra no valor em R$. */
  comissao?: number | string | null
  /** Preço cheio cobrado do cliente (R$), vindo do catálogo. null = usa comissão ÷ parte do barbeiro. */
  preco?: number | string | null
  /** Serviço ou produto (produto tem comissão própria). */
  natureza?: 'servico' | 'produto' | null
  /** Item do catálogo da barbearia de onde veio (nome, preço e comissão). */
  catalogo_id?: string | null
  /** Extra rápido (não ocupa agenda): entra no cálculo dos níveis. */
  rapido?: boolean
}

export type ConfigPlano = {
  colaborador_id: string
  empresa_id: string
  lembrete_ativo: boolean
  hora_inicio: string // 'HH:MM' ou 'HH:MM:SS'
  hora_fim: string
  dias_semana: number[]
  /** Clientes atendidos por mês (base da meta por nível). */
  clientes_mes?: number | null
  /** Média atual de extras no bolso por mês (R$), para comparar. */
  base_extras_mes?: number | string | null
  nivel?: NivelId | null
  lembrete_marketing?: boolean
}

export type ItemTela = {
  id: string
  titulo: string
  dica: string | null
  tipo: 'dia' | 'mes'
  meta: number // 'dia' = 1
  feitas: number // 'dia' = hoje; 'mes' = no mês
  hoje: number // vendas registradas hoje (para desfazer)
  valor?: number // ≈ R$ no bolso por venda (0 = sem valor)
  /** Meta combinada (antes do reequilíbrio). `meta` é a ajustada. */
  metaOriginal?: number
  /** Preço cheio para o cliente (frases de venda dizem o preço). */
  preco?: number | null
  natureza?: 'servico' | 'produto'
}

export type PlanoTela = {
  itens: ItemTela[] // o que mostrar hoje (pendentes e os do dia já vendidos)
  batidasMes: { id: string; titulo: string; meta: number }[] // cotas do mês já batidas (somem da lista)
  lembrete: { ativo: boolean; inicio: string; fim: string } | null
  /** Valor aproximado no bolso (só se os itens tiverem comissão). */
  dinheiro: { ganho: number; meta: number; nivel: NivelId | null; faltamVendas: number; diasRestantes: number } | null
}

export const CONFIG_PADRAO = { lembrete_ativo: true, hora_inicio: '09:00', hora_fim: '19:00', dias_semana: [1, 2, 3, 4, 5, 6] }

const hhmm = (t: string) => t.slice(0, 5)

/** O item vale hoje? ('dia' respeita os dias da semana; vazio = todos.) */
export function valeHoje(item: Pick<ItemPlano, 'tipo' | 'dias_semana' | 'ativo'>, hoje: string): boolean {
  if (!item.ativo) return false
  if (item.tipo === 'mes') return true
  return item.dias_semana.length === 0 || item.dias_semana.includes(diaDaSemana(hoje))
}

/** Monta o plano do dia a partir dos itens e das vendas do mês. */
export function montarPlano(itens: ItemPlano[], registros: { item_id: string; data: string }[], cfg: ConfigPlano | null, hoje: string): PlanoTela | null {
  const ativos = itens.filter((i) => valeHoje(i, hoje)).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo))
  if (!ativos.length) return null
  const mes = anoMesDe(hoje)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes)
  const lista: ItemTela[] = []
  const ajuste = reequilibrar(ativos, doMes)
  for (const i of ativos) {
    const hojeN = doMes.filter((r) => r.item_id === i.id && r.data === hoje).length
    if (i.tipo === 'dia') {
      lista.push({ id: i.id, titulo: i.titulo, dica: i.dica, tipo: 'dia', meta: 1, feitas: Math.min(hojeN, 1), hoje: hojeN, valor: valorDe(i), preco: precoDe(i), natureza: naturezaDe(i) })
    } else {
      // meta do mês nunca trava: passou da quantidade, continua vendendo (e compensa os outros)
      const metaOriginal = Math.max(1, i.meta_mes ?? 1)
      const feitas = doMes.filter((r) => r.item_id === i.id).length
      lista.push({ id: i.id, titulo: i.titulo, dica: i.dica, tipo: 'mes', meta: ajuste[i.id] ?? metaOriginal, metaOriginal, feitas, hoje: hojeN, valor: valorDe(i), preco: precoDe(i), natureza: naturezaDe(i) })
    }
  }
  const c = cfg ?? null
  return {
    itens: lista,
    batidasMes: [],
    lembrete: c ? { ativo: c.lembrete_ativo, inicio: hhmm(c.hora_inicio), fim: hhmm(c.hora_fim) } : null,
    dinheiro: dinheiroDoMes(itens, doMes, c, hoje),
  }
}

/** Ganho aproximado do mês e quanto vale a meta (R$), com quanto falta por dia. */
export function dinheiroDoMes(itens: ItemPlano[], doMes: { item_id: string; data: string }[], cfg: ConfigPlano | null, hoje: string): PlanoTela['dinheiro'] {
  const comValor = itens.filter((i) => valorDe(i) > 0)
  if (!comValor.length) return null
  const mes = anoMesDe(hoje)
  const dias = cfg?.dias_semana ?? []
  const diasMes = diasDeTrabalho(mes, `${mes}-01`, dias)
  let ganho = 0
  let meta = 0
  let faltam = 0
  const ajuste = reequilibrar(itens, doMes)
  for (const i of comValor) {
    const n = doMes.filter((r) => r.item_id === i.id).length
    ganho += n * valorDe(i)
    if (!i.ativo) continue
    const alvo = i.tipo === 'mes' ? Math.max(1, i.meta_mes ?? 1) : diasMes.filter((d) => valeHoje(i, d)).length
    meta += alvo * valorDe(i)
    faltam += Math.max(0, (i.tipo === 'mes' ? ajuste[i.id] ?? alvo : alvo) - n)
  }
  // sem plano escolhido (personalizado): o nome do plano mais parecido
  const nivel = cfg?.nivel ? nivelPorId(cfg.nivel)?.id ?? null : nivelEquivalente(itens, cfg?.clientes_mes)?.id ?? null
  return { ganho: Math.round(ganho), meta: Math.round(meta), nivel, faltamVendas: faltam, diasRestantes: diasDeTrabalho(mes, hoje, dias).length }
}

/** Parte do barbeiro no preço do serviço (comissão de 50%): valor cheio = comissão ÷ 0,5. */
export const PARTE_DO_BARBEIRO = 0.5

/** Preço cheio do item (do catálogo); null quando não foi informado. */
export const precoDe = (i: Pick<ItemPlano, 'preco'>): number | null => {
  const v = Number(i.preco ?? 0)
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null
}
export const naturezaDe = (i: Pick<ItemPlano, 'natureza'>): 'servico' | 'produto' => (i.natureza === 'produto' ? 'produto' : 'servico')

/** Valor cheio de uma venda do item: o preço do catálogo; sem preço, comissão ÷ parte do barbeiro. */
export const cheioDe = (i: Pick<ItemPlano, 'comissao' | 'preco'>) => precoDe(i) ?? Math.round((valorDe(i) / PARTE_DO_BARBEIRO) * 100) / 100

/** Comissão em R$ de uma venda: % sobre o preço (se informado) ou o valor fixo. */
export function comissaoEmReais(preco: number | null, pct: number | null, fixa: number | null): number | null {
  if (pct !== null && pct > 0 && preco !== null && preco > 0) return Math.round(preco * pct) / 100
  if (fixa !== null && fixa > 0) return Math.round(fixa * 100) / 100
  return null
}

export const valorDe = (i: Pick<ItemPlano, 'comissao'>) => {
  const v = Number(i.comissao ?? 0)
  return Number.isFinite(v) && v > 0 ? v : 0
}

/**
 * REEQUILÍBRIO das metas do mês: a meta que vale é o total em R$ combinado.
 * O que ele vende A MAIS de um serviço (acima da quantidade) diminui as metas
 * dos que ainda faltam, na mesma proporção, até o mínimo de 1 de cada no mês.
 * Devolve a meta ajustada por item (só itens 'mes' ativos com valor em R$).
 */
export const MINIMO_POR_SERVICO = 1
export function reequilibrar(itens: ItemPlano[], doMes: { item_id: string }[]): Record<string, number> {
  const mes = itens.filter((i) => i.ativo && i.tipo === 'mes' && valorDe(i) > 0)
  const feitas = (id: string) => doMes.filter((r) => r.item_id === id).length
  const metaDe = (i: ItemPlano) => Math.max(1, i.meta_mes ?? 1)
  const total = mes.reduce((n, i) => n + metaDe(i) * valorDe(i), 0)
  const ganho = mes.reduce((n, i) => n + feitas(i.id) * valorDe(i), 0)
  const faltaReais = Math.max(0, total - ganho)
  const pendentes = mes.filter((i) => feitas(i.id) < metaDe(i))
  const faltaOriginal = pendentes.reduce((n, i) => n + (metaDe(i) - feitas(i.id)) * valorDe(i), 0)
  const fator = faltaOriginal > 0 ? Math.min(1, faltaReais / faltaOriginal) : 1
  const out: Record<string, number> = {}
  // quanto ainda falta de cada um (fracionado); arredonda para baixo e depois
  // completa, um por vez, os de maior fração até cobrir o que falta em R$
  const resto = pendentes.map((i) => {
    const q = (metaDe(i) - feitas(i.id)) * fator
    return { i, base: Math.floor(q + 1e-9), fracao: q - Math.floor(q + 1e-9) }
  })
  let coberto = resto.reduce((n, r) => n + r.base * valorDe(r.i), 0)
  const candidatos = resto.filter((r) => r.fracao > 1e-9)
  while (coberto < faltaReais - 0.01 && candidatos.length) {
    const falta = faltaReais - coberto
    // o que fecha a conta com a menor sobra; se nenhum fecha sozinho, o de maior fração
    const fecha = candidatos.filter((r) => valorDe(r.i) >= falta).sort((a, b) => valorDe(a.i) - valorDe(b.i))[0]
    const r = fecha ?? [...candidatos].sort((a, b) => b.fracao - a.fracao)[0]
    r.base += 1
    coberto += valorDe(r.i)
    candidatos.splice(candidatos.indexOf(r), 1)
  }
  for (const i of mes) {
    const f = feitas(i.id)
    const r = resto.find((x) => x.i.id === i.id)
    out[i.id] = r ? Math.max(MINIMO_POR_SERVICO, f + r.base) : metaDe(i)
  }
  return out
}

/** Dias de trabalho do mês a partir de `desde` (inclusive), nos dias da semana do plano (vazio = todos). */
export function diasDeTrabalho(anoMes: string, desde: string, diasSemana: number[]): string[] {
  const [a, m] = anoMes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const out: string[] = []
  for (let d = 1; d <= ultimo; d++) {
    const data = `${anoMes}-${String(d).padStart(2, '0')}`
    if (data < desde) continue
    if (diasSemana.length && !diasSemana.includes(diaDaSemana(data))) continue
    out.push(data)
  }
  return out
}

/* ---------------------------------------------------------------------- */
/* Planos de dificuldade: meta por cliente atendido (escolhido na reunião  */
/* individual). Sem ranking nem medalha: o ranking com prêmio é do BarberMeta. */
/* ---------------------------------------------------------------------- */

export type NivelId = 'facil' | 'moderado' | 'desafiador' | 'intenso'

/**
 * taxa = parte dos clientes que compra um extra rápido; taxaProduto = parte que
 * leva um produto; agenda = metas pequenas dos serviços que precisam de horário
 * (selagem, limpeza e os outros "não rápidos").
 */
export const NIVEIS: { id: NivelId; rotulo: string; emoji: string; taxa: number; taxaProduto: number; frase: string; agenda: { selagem: number; limpeza: number; outro: number } }[] = [
  { id: 'facil', rotulo: 'Fácil', emoji: '🟢', taxa: 0.1, taxaProduto: 0.03, frase: '1 extra rápido a cada 10 clientes', agenda: { selagem: 1, limpeza: 1, outro: 1 } },
  { id: 'moderado', rotulo: 'Moderado', emoji: '🟡', taxa: 0.15, taxaProduto: 0.05, frase: '1 extra rápido a cada 7 clientes', agenda: { selagem: 2, limpeza: 1, outro: 1 } },
  { id: 'desafiador', rotulo: 'Desafiador', emoji: '🟠', taxa: 0.2, taxaProduto: 0.08, frase: '1 extra rápido a cada 5 clientes', agenda: { selagem: 3, limpeza: 2, outro: 2 } },
  { id: 'intenso', rotulo: 'Intenso', emoji: '🔴', taxa: 0.25, taxaProduto: 0.1, frase: '1 extra rápido a cada 4 clientes', agenda: { selagem: 4, limpeza: 3, outro: 3 } },
]
/**
 * Plano personalizado (metas feitas à mão): qual dos quatro ele mais parece,
 * pela proporção de extras rápidos por cliente no mês.
 */
export function nivelEquivalente(itens: ItemPlano[], clientesMes: number | null | undefined): (typeof NIVEIS)[number] | null {
  if (!clientesMes || clientesMes <= 0) return null
  const { rapidas } = valorDoPlano(itens)
  if (!rapidas) return null
  const taxa = rapidas / clientesMes
  return NIVEIS.reduce((perto, n) => (Math.abs(n.taxa - taxa) < Math.abs(perto.taxa - taxa) ? n : perto))
}

/** Nomes antigos (bronze, prata, ouro, diamante) continuam valendo. */
const NOME_ANTIGO: Record<string, NivelId> = { bronze: 'facil', prata: 'moderado', ouro: 'desafiador', diamante: 'intenso' }
export const nivelPorId = (id: string | null | undefined) => NIVEIS.find((n) => n.id === (id && NOME_ANTIGO[id] ? NOME_ANTIGO[id] : id)) ?? null

/** Tipo de serviço ou produto pelo nome (para frases, pesos e sugestões). */
export type CategoriaServico = 'depilacao' | 'sobrancelha' | 'lanbena' | 'lanbena_testa' | 'hidratacao' | 'selagem' | 'limpeza' | 'barboterapia' | 'pigmentacao' | 'coloracao' | 'outro'
export type CategoriaProduto = 'pomada' | 'oleo' | 'balm' | 'shampoo' | 'perfume' | 'produto'
export type Categoria = CategoriaServico | CategoriaProduto
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function categoriaDe(titulo: string, natureza: 'servico' | 'produto' | null = 'servico'): Categoria {
  const t = semAcento(titulo)
  if (natureza === 'produto') {
    if (/pomada|cera|clay|argila|gel|modelador|matte/.test(t)) return 'pomada'
    if (/oleo/.test(t)) return 'oleo'
    if (/balm|balsamo/.test(t)) return 'balm'
    if (/shampoo|xampu|condicionador/.test(t)) return 'shampoo'
    if (/perfume|colonia|pos.?barba|splash|fragrancia/.test(t)) return 'perfume'
    return 'produto'
  }
  if (/sobrancelh|sombrancelh/.test(t)) return 'sobrancelha'
  if (/depila/.test(t)) return 'depilacao'
  if (/lanb|lamb|mascara|cravo/.test(t)) return /testa|rosto/.test(t) ? 'lanbena_testa' : 'lanbena'
  if (/hidrat/.test(t)) return 'hidratacao'
  if (/selag|progressiva|botox|alisa/.test(t)) return 'selagem'
  if (/limpeza|pele/.test(t)) return 'limpeza'
  if (/barboterap|toalha|terapia/.test(t)) return 'barboterapia'
  if (/pigment/.test(t)) return 'pigmentacao'
  if (/platin|luzes|nevou|color|tint|descolor|reflexo/.test(t)) return 'coloracao'
  return 'outro'
}

/** Serviço feito na hora, sem ocupar agenda (entra no "1 extra a cada X clientes"). */
export const RAPIDO_POR_PADRAO: Record<CategoriaServico, boolean> = {
  depilacao: true,
  sobrancelha: true,
  lanbena: true,
  lanbena_testa: true,
  hidratacao: true,
  barboterapia: true,
  pigmentacao: true,
  selagem: false,
  limpeza: false,
  coloracao: false,
  outro: true,
}

/** Como dividir os extras rápidos entre os serviços (os mais fáceis de vender pesam mais). */
const PESO_RAPIDO: Partial<Record<Categoria, number>> = { depilacao: 45, sobrancelha: 35, lanbena: 25, lanbena_testa: 10, hidratacao: 20, barboterapia: 15, pigmentacao: 15 }
const pesoRapido = (i: ItemPlano) => PESO_RAPIDO[categoriaDe(i.titulo)] ?? 20

export type Simulacao = {
  nivel: (typeof NIVEIS)[number]
  rapidas: number
  porDia: number
  itens: { id: string; titulo: string; meta: number; valor: number }[]
  valor: number // ≈ R$ no bolso no mês
  aMais: number | null // ≈ R$ acima da média atual
}

/** Metas de cada serviço e produto num nível, para quem atende `clientesMes` clientes. */
export function simularNivel(itens: ItemPlano[], clientesMes: number, nivelId: NivelId, diasNoMes: number, baseMes: number | null): Simulacao {
  const nivel = nivelPorId(nivelId)!
  const ativos = itens.filter((i) => i.ativo && i.tipo === 'mes')
  const servicos = ativos.filter((i) => naturezaDe(i) === 'servico')
  const produtos = ativos.filter((i) => naturezaDe(i) === 'produto')
  const rapidos = servicos.filter((i) => i.rapido)
  const rapidas = Math.max(rapidos.length ? 1 : 0, Math.round(clientesMes * nivel.taxa))
  const pesoTotal = rapidos.reduce((n, i) => n + pesoRapido(i), 0) || 1
  const metas: Record<string, number> = {}
  let distribuidas = 0
  rapidos.forEach((i, k) => {
    const m = k === rapidos.length - 1 ? Math.max(1, rapidas - distribuidas) : Math.max(1, Math.round((rapidas * pesoRapido(i)) / pesoTotal))
    metas[i.id] = m
    distribuidas += m
  })
  for (const i of servicos.filter((x) => !x.rapido)) {
    const c = categoriaDe(i.titulo)
    metas[i.id] = c === 'selagem' ? nivel.agenda.selagem : c === 'limpeza' ? nivel.agenda.limpeza : nivel.agenda.outro
  }
  // produtos: parte dos clientes leva um produto, dividido igual entre eles (mínimo 1 de cada)
  if (produtos.length) {
    const total = Math.max(produtos.length, Math.round(clientesMes * nivel.taxaProduto))
    const base = Math.floor(total / produtos.length)
    produtos.forEach((i, k) => {
      metas[i.id] = Math.max(1, base + (k < total - base * produtos.length ? 1 : 0))
    })
  }
  const linhas = ativos.map((i) => ({ id: i.id, titulo: i.titulo, meta: metas[i.id], valor: metas[i.id] * valorDe(i) }))
  const valor = Math.round(linhas.reduce((n, l) => n + l.valor, 0))
  return {
    nivel,
    rapidas: rapidos.reduce((n, i) => n + metas[i.id], 0),
    porDia: diasNoMes ? rapidos.reduce((n, i) => n + metas[i.id], 0) / diasNoMes : 0,
    itens: linhas,
    valor,
    aMais: baseMes === null ? null : Math.round(valor - baseMes),
  }
}

/** Pendentes = o que ainda falta oferecer/vender hoje (para o lembrete). */
export function pendentes(p: PlanoTela | null): ItemTela[] {
  return (p?.itens ?? []).filter((i) => i.feitas < i.meta)
}

/**
 * Lembrete de hora em hora: devolve a hora "cheia" a avisar agora (ou null).
 * Avisa no começo de cada hora dentro da janela [início, fim), nos dias do plano.
 */
export function horaDoLembrete(cfg: Pick<ConfigPlano, 'lembrete_ativo' | 'hora_inicio' | 'hora_fim' | 'dias_semana'>, hoje: string, minutosDoDia: number, toleranciaMin = 10): number | null {
  if (!cfg.lembrete_ativo) return null
  if (cfg.dias_semana.length && !cfg.dias_semana.includes(diaDaSemana(hoje))) return null
  const ini = minutosDeHorario(hhmm(cfg.hora_inicio))
  const fim = minutosDeHorario(hhmm(cfg.hora_fim))
  if (minutosDoDia < ini || minutosDoDia >= fim) return null
  // marcos: início, início+60, início+120… (respeita início "quebrado", ex.: 09:30)
  const desde = minutosDoDia - ini
  if (desde % 60 >= toleranciaMin) return null
  return Math.floor(desde / 60)
}

/** Qual serviço lembrar nesta hora (vai alternando entre os pendentes). */
export function escolherLembrete(lista: ItemTela[], indiceHora: number): ItemTela | null {
  if (!lista.length) return null
  return lista[indiceHora % lista.length]
}

/** Linha do plano no painel do dono (cartão do colaborador). */
export type ResumoVenda = { id: string; titulo: string; tipo: 'dia' | 'mes'; meta: number; feitas: number; noDia: number }

/**
 * Andamento do plano no dia exibido: metas do mês (vendidas no mês até aquele
 * dia) e os serviços do dia que valiam naquele dia.
 */
export function resumoVendas(itens: ItemPlano[], registros: { item_id: string; data: string }[], dia: string): ResumoVenda[] {
  const mes = anoMesDe(dia)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes && r.data <= dia)
  return itens
    .filter((i) => valeHoje(i, dia))
    .sort((a, b) => Number(a.tipo === 'mes') - Number(b.tipo === 'mes') || a.ordem - b.ordem || a.titulo.localeCompare(b.titulo))
    .map((i) => {
      const noDia = doMes.filter((r) => r.item_id === i.id && r.data === dia).length
      return i.tipo === 'mes'
        ? { id: i.id, titulo: i.titulo, tipo: 'mes' as const, meta: Math.max(1, i.meta_mes ?? 1), feitas: doMes.filter((r) => r.item_id === i.id).length, noDia }
        : { id: i.id, titulo: i.titulo, tipo: 'dia' as const, meta: 1, feitas: Math.min(noDia, 1), noDia }
    })
}

/** Linha do plano no fechamento do mês (tela Mês do dono). */
export type ResumoVendaMes = { id: string; titulo: string; tipo: 'dia' | 'mes'; meta: number; feitas: number; valor: number }

/**
 * Andamento do mês: metas do mês (vendidas / meta) e serviços do dia (dias em
 * que vendeu / dias em que valia, até `ate`). Entram os itens ativos e os que
 * tiveram venda no mês (mesmo se pausados depois).
 */
export function resumoVendasMes(itens: ItemPlano[], registros: { item_id: string; data: string }[], anoMes: string, ate: string): ResumoVendaMes[] {
  const doMes = registros.filter((r) => anoMesDe(r.data) === anoMes && r.data <= ate)
  const [a, m] = anoMes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const dias: string[] = []
  for (let d = 1; d <= ultimo; d++) {
    const data = `${anoMes}-${String(d).padStart(2, '0')}`
    if (data <= ate) dias.push(data)
  }
  return itens
    .filter((i) => i.ativo || doMes.some((r) => r.item_id === i.id))
    .sort((x, y) => Number(x.tipo === 'mes') - Number(y.tipo === 'mes') || x.ordem - y.ordem || x.titulo.localeCompare(y.titulo))
    .map((i) => {
      const dele = doMes.filter((r) => r.item_id === i.id)
      if (i.tipo === 'mes') return { id: i.id, titulo: i.titulo, tipo: 'mes' as const, meta: Math.max(1, i.meta_mes ?? 1), feitas: dele.length, valor: dele.length * valorDe(i) }
      const valia = dias.filter((d) => valeHoje({ ...i, ativo: true }, d))
      const vendidos = new Set(dele.map((r) => r.data))
      const feitas = valia.filter((d) => vendidos.has(d)).length
      return { id: i.id, titulo: i.titulo, tipo: 'dia' as const, meta: valia.length, feitas, valor: feitas * valorDe(i) }
    })
    .filter((r) => r.meta > 0 || r.feitas > 0)
}

/** Valor do plano com as metas atuais (ou com metas editadas na tela). */
export function valorDoPlano(itens: ItemPlano[], metas: Record<string, number> = {}, baseMes: number | null = null, diasNoMes = 0) {
  const ativos = itens.filter((i) => i.ativo && i.tipo === 'mes')
  const meta = (i: ItemPlano) => Math.max(0, metas[i.id] ?? i.meta_mes ?? 0)
  const valor = Math.round(ativos.reduce((n, i) => n + meta(i) * valorDe(i), 0))
  const rapidas = ativos.filter((i) => i.rapido).reduce((n, i) => n + meta(i), 0)
  return { valor, aMais: baseMes === null ? null : Math.round(valor - baseMes), rapidas, porDia: diasNoMes ? rapidas / diasNoMes : 0 }
}
