import { anoMesDe, diaDaSemana, hojeSP, minutosDeHorario } from '@/lib/tarefix/datas'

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
  /** Reunião: quantos ele vendeu no mês passado (null = não sabe). */
  base_mes?: number | null
  /** Reunião: 1 = tem facilidade (meta maior), -1 = dificuldade (meta menor), 0 = normal. */
  facilidade?: number | null
  /** Vindo do catálogo (não é coluna do plano): já vem incluso na assinatura do clube. */
  incluso_clube?: boolean
  /** Vindo do catálogo: comissão em % do preço (cai junto com o desconto do assinante). */
  comissao_por_pct?: boolean
  /** Sem meta: produto que ele lança quando vende (fora da meta e do nível; a comissão conta). */
  sem_meta?: boolean | null
}

/** Item sem meta (produto lançado quando vende): fica fora da meta e do nível. */
export const semMeta = (i: Pick<ItemPlano, 'sem_meta'>) => i.sem_meta === true
/** Item que entra na meta do mês (ativo, do mês e com meta). */
const daMeta = (i: Pick<ItemPlano, 'ativo' | 'tipo' | 'sem_meta'>) => i.ativo && i.tipo === 'mes' && !semMeta(i)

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
  /** Reunião (antiga): atendimentos por dia. Agora vale a média dos últimos meses (historico). */
  atend_dia?: number | string | null
  /** Reunião: últimos meses digitados pelo dono (atendimentos, total dos extras, R$ por item). */
  historico?: Historico | null
  /** Reunião: % dos atendimentos que é de assinante do clube. */
  pct_assinantes?: number | null
  /** Reunião: quanto sobra de horário na agenda (serviços que precisam de horário). */
  agenda?: Agenda | null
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
  /** Clube com desconto neste item: o segundo botão ("+1 assinante") e quanto vale. */
  assinante?: { desconto: number; valor: number; preco: number }
}

export type PlanoTela = {
  itens: ItemTela[] // o que mostrar hoje (pendentes e os do dia já vendidos)
  /** Produtos sem meta: ele lança quando vende (a comissão conta; ponto na campanha). */
  produtos?: ItemTela[]
  /** Serviços da campanha de pontos que não têm preço (cliente novo, assinatura...): só pontos. */
  pontos?: PontosCampanhaTela | null
  batidasMes: { id: string; titulo: string; meta: number }[] // cotas do mês já batidas (somem da lista)
  lembrete: { ativo: boolean; inicio: string; fim: string } | null
  /** Valor aproximado no bolso (só se os itens tiverem comissão). */
  dinheiro: { ganho: number; meta: number; nivel: NivelId | null; faltamVendas: number; diasRestantes: number; /** alguma venda antiga do mês sem valor gravado (estimada) */ estimado: boolean; /** bônus da meta do plano (se o dono ligou) */ bonus?: SituacaoBonusVendas | null } | null
  /** Extrato do mês: cada venda com o valor e a comissão (para o barbeiro conferir). */
  extrato?: Extrato
  /** o dia da tela (AAAA-MM-DD), para marcar venda esquecida de ontem */
  dia?: string
}

/** Serviços da campanha de pontos na tela de vendas (Turbo do BarberMeta 2.0): só pontos, sem valor. */
export type PontosCampanhaTela = {
  servicos: { id: string; nome: string; pontos: number; hoje: number; mes: number }[]
  /** Pontos do mês nesses serviços. */
  totalMes: number
  /** Bônus da campanha por assinaturas vendidas no mês (ex.: 10 assinaturas = R$ 200). */
  bonus?: { meta: number; valor: number; feitas: number } | null
}

/** Uma venda no extrato do mês. */
export type LinhaExtrato = {
  id: string
  data: string
  titulo: string
  assinante: boolean
  desconto: number
  preco: number
  comissao: number
  /** marcada num dia depois da venda (venda esquecida) */
  depois: boolean
  /** lançada ou corrigida pelo dono */
  peloDono: boolean
  /** veio do relatório do sistema (Agenda Serviço etc.), conferida pelo BarberMeta */
  peloSistema: boolean
  /** venda antiga, sem valor gravado: estimada pelo item */
  estimado: boolean
  /** produto (pomada, shampoo...); senão é serviço extra */
  produto: boolean
}
/** Vendas e comissão de uma parte (serviços extras ou produtos). */
export type ParteComissao = { vendas: number; cheio: number; comissao: number }
export type Extrato = {
  linhas: LinhaExtrato[]
  vendas: number
  cheio: number
  comissao: number
  estimado: boolean
  porItem: { titulo: string; vendas: number; assinantes: number; cheio: number; comissao: number }[]
  /** a comissão separada: serviços extras e produtos (a soma é a comissão do mês) */
  servicos: ParteComissao
  produtos: ParteComissao
}

export type RegistroExtrato = { id?: string; item_id: string; data: string; criado_em?: string | null; desconto_pct?: number | string | null; pelo_dono?: boolean | null; pelo_sistema?: boolean | null } & ValoresRegistro

const centavos = (v: number) => Math.round(v * 100) / 100

/**
 * Resumo do barbeiro na tela dele: extras de hoje e do mês e quanto ficou no
 * bolso (a comissão gravada em cada venda). Os mesmos números do fechamento
 * das 20h no celular dele; nunca o total da barbearia.
 */
export function resumoDoBarbeiro(extrato: Pick<Extrato, 'linhas'> | null | undefined, dia: string) {
  const linhas = extrato?.linhas ?? []
  return { hoje: resumoDasLinhas(linhas.filter((l) => l.data === dia)), mes: resumoDasLinhas(linhas) }
}

/** Total e a comissão separada em serviços extras e produtos. */
export type ResumoComissao = { vendas: number; comissao: number; servicos: ParteComissao; produtos: ParteComissao }

/** Soma uma parte (serviços ou produtos) das vendas. */
export function parteDasLinhas(linhas: Pick<LinhaExtrato, 'preco' | 'comissao'>[]): ParteComissao {
  return { vendas: linhas.length, cheio: centavos(linhas.reduce((n, l) => n + l.preco, 0)), comissao: centavos(linhas.reduce((n, l) => n + l.comissao, 0)) }
}

export function resumoDasLinhas(linhas: Pick<LinhaExtrato, 'preco' | 'comissao' | 'produto'>[]): ResumoComissao {
  const servicos = parteDasLinhas(linhas.filter((l) => !l.produto))
  const produtos = parteDasLinhas(linhas.filter((l) => l.produto))
  return { vendas: linhas.length, comissao: centavos(servicos.comissao + produtos.comissao), servicos, produtos }
}

/**
 * Extrato do mês de um barbeiro: as vendas do mais novo para o mais antigo,
 * com o valor que o cliente pagou e a comissão (gravados na hora da venda),
 * o total e o resumo por item (para o fechamento das comissões).
 */
export function extratoDoMes(itens: (Pick<ItemPlano, 'id' | 'titulo' | 'comissao' | 'preco'> & Partial<Pick<ItemPlano, 'natureza'>>)[], registros: RegistroExtrato[], anoMes: string, ate?: string): Extrato {
  const item = new Map(itens.map((i) => [i.id, i]))
  const doMes = registros.filter((r) => anoMesDe(r.data) === anoMes && (!ate || r.data <= ate))
  const linhas: LinhaExtrato[] = doMes
    .map((r) => {
      const i = item.get(r.item_id)
      return {
        id: r.id ?? `${r.item_id}:${r.data}:${r.criado_em ?? ''}`,
        data: r.data,
        titulo: i?.titulo ?? 'Serviço',
        assinante: r.assinante === true,
        desconto: Number(r.desconto_pct ?? 0) || 0,
        preco: centavos(cheioDoRegistro(r, i)),
        comissao: centavos(comissaoDoRegistro(r, i)),
        depois: Boolean(r.criado_em) && hojeSP(new Date(r.criado_em as string)) > r.data,
        peloDono: r.pelo_dono === true && r.pelo_sistema !== true,
        peloSistema: r.pelo_sistema === true,
        estimado: !temValor(r),
        produto: i ? naturezaDe(i) === 'produto' : false,
        criado: r.criado_em ?? '',
      }
    })
    .sort((a, b) => b.data.localeCompare(a.data) || b.criado.localeCompare(a.criado))
    .map(({ criado: _c, ...l }) => l)
  const porItem = new Map<string, Extrato['porItem'][number]>()
  for (const l of linhas) {
    const g = porItem.get(l.titulo) ?? { titulo: l.titulo, vendas: 0, assinantes: 0, cheio: 0, comissao: 0 }
    g.vendas++
    if (l.assinante) g.assinantes++
    g.cheio = centavos(g.cheio + l.preco)
    g.comissao = centavos(g.comissao + l.comissao)
    porItem.set(l.titulo, g)
  }
  return {
    linhas,
    vendas: linhas.length,
    cheio: centavos(linhas.reduce((n, l) => n + l.preco, 0)),
    comissao: centavos(linhas.reduce((n, l) => n + l.comissao, 0)),
    estimado: linhas.some((l) => l.estimado && (l.preco > 0 || l.comissao > 0)),
    porItem: Array.from(porItem.values()).sort((a, b) => b.comissao - a.comissao || b.vendas - a.vendas || a.titulo.localeCompare(b.titulo)),
    servicos: parteDasLinhas(linhas.filter((l) => !l.produto)),
    produtos: parteDasLinhas(linhas.filter((l) => l.produto)),
  }
}

/** Valor gravado na venda (null = venda antiga: estima pelo item do plano). */
export type ValoresRegistro = { preco?: number | string | null; comissao?: number | string | null; assinante?: boolean | null }
const gravado = (v: unknown) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))
/** A venda tem o valor exato gravado? */
export const temValor = (r: ValoresRegistro) => gravado(r.preco)
/** Quanto o cliente pagou nesta venda (exato; venda antiga: o preço do item). */
export const cheioDoRegistro = (r: ValoresRegistro, i?: Pick<ItemPlano, 'comissao' | 'preco'> | null): number => (gravado(r.preco) ? Number(r.preco) : i ? cheioDe(i) : 0)
/** Comissão do barbeiro nesta venda (exata; venda antiga: a comissão do item). */
export const comissaoDoRegistro = (r: ValoresRegistro, i?: Pick<ItemPlano, 'comissao'> | null): number => (gravado(r.comissao) ? Number(r.comissao) : i ? valorDe(i) : 0)

export const CONFIG_PADRAO = { lembrete_ativo: true, hora_inicio: '09:00', hora_fim: '19:00', dias_semana: [1, 2, 3, 4, 5, 6] }

const hhmm = (t: string) => t.slice(0, 5)

/** O item vale hoje? ('dia' respeita os dias da semana; vazio = todos.) */
export function valeHoje(item: Pick<ItemPlano, 'tipo' | 'dias_semana' | 'ativo'>, hoje: string): boolean {
  if (!item.ativo) return false
  if (item.tipo === 'mes') return true
  return item.dias_semana.length === 0 || item.dias_semana.includes(diaDaSemana(hoje))
}

/* ---------------------------------------------------------------- */
/* Bônus da meta do plano de vendas (o dono liga; vale para a equipe) */
/* ---------------------------------------------------------------- */

/** Um nível do bônus: bateu `percentual`% da meta do plano no mês → ganha `premio`. */
export type NivelBonusVendas = { percentual: number; premio: string }
export type BonusVendas = { niveis: NivelBonusVendas[] }
export type SituacaoBonusVendas = {
  /** % da meta do plano (comissão do mês ÷ meta), sem arredondar para cima */
  pct: number
  niveis: NivelBonusVendas[]
  atingido: NivelBonusVendas | null
  proximo: NivelBonusVendas | null
  /** quanto falta de comissão (R$) para o próximo nível */
  faltaReais: number | null
  /** prêmio do nível atingido em R$ (null = prêmio que não é dinheiro, ex.: "folga extra") */
  valor: number | null
}

export const MAX_PCT_BONUS = 300

/** Níveis válidos (1% a 300%, com prêmio), do menor para o maior. */
export function niveisBonusVendas(v: unknown): NivelBonusVendas[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((n): n is NivelBonusVendas => Boolean(n) && Number.isFinite(Number(n.percentual)) && typeof n.premio === 'string' && n.premio.trim() !== '')
    .map((n) => ({ percentual: Math.max(1, Math.min(MAX_PCT_BONUS, Math.round(Number(n.percentual)))), premio: n.premio.trim().slice(0, 40) }))
    .sort((a, b) => a.percentual - b.percentual)
}

/** Bônus da empresa (null = desligado ou sem níveis). */
export function bonusDaEmpresa(e: { extrafix_bonus_ativo?: boolean | null; extrafix_bonus_niveis?: unknown } | null | undefined): BonusVendas | null {
  if (!e?.extrafix_bonus_ativo) return null
  const niveis = niveisBonusVendas(e.extrafix_bonus_niveis)
  return niveis.length ? { niveis } : null
}

/** "R$ 50", "50", "R$ 1.250,50", "50 reais" → número; "Folga extra" → null. */
export function valorDoPremio(premio: string): number | null {
  const m = premio
    .trim()
    .toLowerCase()
    .match(/^(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?(?:\s*(?:reais|real))?$/)
  if (!m) return null
  const v = Number(`${m[1].replace(/\./g, '')}.${m[2] ?? '0'}`)
  return Number.isFinite(v) && v > 0 ? v : null
}

/** Onde o barbeiro está no bônus: nível batido, o próximo e quanto falta (R$ de comissão). */
export function situacaoBonusVendas(b: BonusVendas | null | undefined, ganho: number, meta: number): SituacaoBonusVendas | null {
  if (!b || !b.niveis.length || !(meta > 0)) return null
  const pct = Math.floor((ganho / meta) * 1000) / 10 // 99,96% não vira 100%
  let atingido: NivelBonusVendas | null = null
  let proximo: NivelBonusVendas | null = null
  for (const n of b.niveis) {
    if (pct >= n.percentual) atingido = n
    else if (!proximo) proximo = n
  }
  // centavos para cima, sem o erro de ponto flutuante (80 − 79,99 = 0,01, não 0,02)
  const faltaReais = proximo ? Math.max(0.01, Math.ceil(Number((((meta * proximo.percentual) / 100 - ganho) * 100).toFixed(6))) / 100) : null
  return { pct, niveis: b.niveis, atingido, proximo, faltaReais, valor: atingido ? valorDoPremio(atingido.premio) : null }
}

/** Monta o plano do dia a partir dos itens e das vendas do mês. */
export type ContextoVenda = { clube?: Clube | null; catalogo?: Map<string, CatalogoValor>; bonus?: BonusVendas | null }

export function montarPlano(itens: ItemPlano[], registros: RegistroExtrato[], cfg: ConfigPlano | null, hoje: string, ctx: ContextoVenda = {}): PlanoTela | null {
  const deHoje = itens.filter((i) => valeHoje(i, hoje)).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo))
  const ativos = deHoje.filter((i) => !semMeta(i))
  const livres = deHoje.filter(semMeta)
  if (!ativos.length && !livres.length) return null
  const mes = anoMesDe(hoje)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes)
  const lista: ItemTela[] = []
  const ajuste = reequilibrar(ativos, doMes)
  for (const i of ativos) {
    const hojeN = doMes.filter((r) => r.item_id === i.id && r.data === hoje).length
    // o que a venda vai gravar: cheio e, com clube, o valor do assinante
    const cat = i.catalogo_id ? ctx.catalogo?.get(i.catalogo_id) ?? null : null
    const cheia = valorDaVenda(i, cat, 0)
    const desc = descontoDoAssinante(i, ctx.clube)
    const ass = desc > 0 ? valorDaVenda(i, cat, desc) : null
    const base = { id: i.id, titulo: i.titulo, dica: i.dica, hoje: hojeN, valor: cheia.comissao, preco: precoDe(i) ?? (cat ? precoDe({ preco: cat.preco }) : null), natureza: naturezaDe(i), ...(ass ? { assinante: { desconto: desc, valor: ass.comissao, preco: ass.preco } } : {}) }
    if (i.tipo === 'dia') {
      lista.push({ ...base, tipo: 'dia', meta: 1, feitas: Math.min(hojeN, 1) })
    } else {
      // meta do mês nunca trava: passou da quantidade, continua vendendo (e compensa os outros)
      const metaOriginal = Math.max(1, i.meta_mes ?? 1)
      const feitas = doMes.filter((r) => r.item_id === i.id).length
      lista.push({ ...base, tipo: 'mes', meta: ajuste[i.id] ?? metaOriginal, metaOriginal, feitas })
    }
  }
  const produtos: ItemTela[] = livres
    .map((i) => {
      const cat = i.catalogo_id ? ctx.catalogo?.get(i.catalogo_id) ?? null : null
      const cheia = valorDaVenda(i, cat, 0)
      const desc = descontoDoAssinante(i, ctx.clube)
      const ass = desc > 0 ? valorDaVenda(i, cat, desc) : null
      return {
        id: i.id, titulo: i.titulo, dica: i.dica, tipo: 'mes' as const, meta: 0,
        feitas: doMes.filter((r) => r.item_id === i.id).length,
        hoje: doMes.filter((r) => r.item_id === i.id && r.data === hoje).length,
        valor: cheia.comissao, preco: precoDe(i) ?? (cat ? precoDe({ preco: cat.preco }) : null), natureza: 'produto' as const,
        ...(ass ? { assinante: { desconto: desc, valor: ass.comissao, preco: ass.preco } } : {}),
      }
    })
    .sort((a, b) => b.feitas - a.feitas || a.titulo.localeCompare(b.titulo))
  const c = cfg ?? null
  const dinheiro = dinheiroDoMes(itens, doMes, c, hoje)
  return {
    itens: lista,
    ...(produtos.length ? { produtos } : {}),
    batidasMes: [],
    lembrete: c ? { ativo: c.lembrete_ativo, inicio: hhmm(c.hora_inicio), fim: hhmm(c.hora_fim) } : null,
    dinheiro: dinheiro && ctx.bonus ? { ...dinheiro, bonus: situacaoBonusVendas(ctx.bonus, dinheiro.ganho, dinheiro.meta) } : dinheiro,
    extrato: extratoDoMes(itens, doMes, mes, hoje),
    dia: hoje,
  }
}

/** Ganho aproximado do mês e quanto vale a meta (R$), com quanto falta por dia. */
export function dinheiroDoMes(itens: ItemPlano[], doMes: ({ item_id: string; data: string } & ValoresRegistro)[], cfg: ConfigPlano | null, hoje: string): PlanoTela['dinheiro'] {
  const comValor = itens.filter((i) => valorDe(i) > 0)
  if (!comValor.length) return null
  const mes = anoMesDe(hoje)
  const dias = cfg?.dias_semana ?? []
  const diasMes = diasDeTrabalho(mes, `${mes}-01`, dias)
  let ganho = 0
  let meta = 0
  let faltam = 0
  let estimado = false
  const ajuste = reequilibrar(itens, doMes)
  for (const i of comValor) {
    const dele = doMes.filter((r) => r.item_id === i.id)
    const n = dele.length
    // o que ele ganhou de verdade (valor gravado em cada venda)
    for (const r of dele) {
      ganho += comissaoDoRegistro(r, i)
      if (!temValor(r)) estimado = true
    }
    if (!i.ativo || semMeta(i)) continue
    const alvo = i.tipo === 'mes' ? Math.max(1, i.meta_mes ?? 1) : diasMes.filter((d) => valeHoje(i, d)).length
    meta += alvo * valorDe(i)
    faltam += Math.max(0, (i.tipo === 'mes' ? ajuste[i.id] ?? alvo : alvo) - n)
  }
  // sem plano escolhido (personalizado): o nome do plano mais parecido
  const nivel = cfg?.nivel ? nivelPorId(cfg.nivel)?.id ?? null : nivelEquivalente(itens, cfg?.clientes_mes)?.id ?? null
  return { ganho: Math.round(ganho * 100) / 100, meta: Math.round(meta), nivel, faltamVendas: faltam, diasRestantes: diasDeTrabalho(mes, hoje, dias).length, estimado }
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

/** Preço e comissão como estão no catálogo (fonte do valor de cada venda). */
export type CatalogoValor = { preco: number | string | null; comissao_pct: number | string | null; comissao: number | string | null; incluso_clube?: boolean | null }
const numOuNull = (v: unknown): number | null => (gravado(v) ? Number(v) : null)
const pct0a100 = (v: unknown) => Math.min(100, Math.max(0, Number(v) || 0))

/**
 * Desconto do assinante do clube neste item, em %. Serviço: o desconto dos
 * serviços (o incluso na assinatura não tem: o assinante não paga por ele).
 * Produto: só se o dono ligou o desconto em produtos.
 */
export function descontoDoAssinante(i: Pick<ItemPlano, 'natureza' | 'incluso_clube'>, clube: Clube | null | undefined): number {
  if (!clube?.ativo) return 0
  if (naturezaDe(i) === 'produto') return pct0a100(clube.descontoProdutosPct ?? 0)
  if (i.incluso_clube) return 0
  return pct0a100(clube.descontoPct)
}

/**
 * Valor exato de UMA venda: o preço que o cliente paga (com o desconto) e a
 * comissão do barbeiro. Comissão em % cai junto com o desconto; em R$ fixo,
 * não muda. Sem catálogo (item antigo): parte do valor do próprio item.
 */
export function valorDaVenda(i: Pick<ItemPlano, 'comissao' | 'preco' | 'comissao_por_pct'>, cat: CatalogoValor | null, descontoPct: number): { preco: number; comissao: number; desconto: number } {
  const d = pct0a100(descontoPct)
  const r2 = (v: number) => Math.round(v * 100) / 100
  const precoCat = cat ? numOuNull(cat.preco) : null
  const preco = r2((precoCat ?? cheioDe(i)) * (1 - d / 100))
  const comissao =
    cat && precoCat !== null
      ? comissaoEmReais(preco, numOuNull(cat.comissao_pct), numOuNull(cat.comissao)) ?? 0
      : r2(valorDe(i) * (i.comissao_por_pct === false ? 1 : 1 - d / 100))
  return { preco, comissao, desconto: d }
}

/**
 * REEQUILÍBRIO das metas do mês: a meta que vale é o total em R$ combinado.
 * O que ele vende A MAIS de um serviço (acima da quantidade) diminui as metas
 * dos que ainda faltam, na mesma proporção, até o mínimo de 1 de cada no mês.
 * Devolve a meta ajustada por item (só itens 'mes' ativos com valor em R$).
 */
export const MINIMO_POR_SERVICO = 1
export function reequilibrar(itens: ItemPlano[], doMes: { item_id: string }[]): Record<string, number> {
  const mes = itens.filter((i) => daMeta(i) && valorDe(i) > 0)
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
  itens: { id: string; titulo: string; meta: number; valor: number; faturamento: number }[]
  valor: number // ≈ R$ no bolso no mês
  aMais: number | null // ≈ R$ acima da média atual
  faturamento: number // ≈ R$ que entra na barbearia no mês (preço cheio)
  faturamentoAMais: number | null // ≈ R$ acima do que a barbearia fatura hoje com ele
}

/* ---------------------------------------------------------------------- */
/* Roteiro da reunião: como ele está hoje, o que faz (e onde tem           */
/* facilidade), a agenda e o clube de assinatura da barbearia.             */
/* ---------------------------------------------------------------------- */

export type Agenda = 'lotada' | 'pouco' | 'bastante'
export const AGENDAS: { id: Agenda; rotulo: string; sub: string; mult: number }[] = [
  { id: 'lotada', rotulo: 'Lotada', sub: 'Quase não sobra horário na semana', mult: 0.5 },
  { id: 'pouco', rotulo: 'Sobra pouco', sub: 'Alguns horários livres na semana', mult: 1 },
  { id: 'bastante', rotulo: 'Sobra bastante', sub: 'Vários horários vazios na semana', mult: 2 },
]
/** Clube de assinatura da barbearia: % de desconto do assinante nos extras (0 = paga cheio). */
/** descontoPct = nos serviços extras · descontoProdutosPct = nos produtos (null = sem desconto em produto). */
export type Clube = { ativo: boolean; descontoPct: number; descontoProdutosPct?: number | null }
export type Contexto = { clube?: Clube | null; pctAssinantes?: number | null; agenda?: Agenda | null; baseFaturamento?: number | null }

const entre01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)
export const facilidadeDe = (i: Pick<ItemPlano, 'facilidade'>): -1 | 0 | 1 => (i.facilidade === 1 ? 1 : i.facilidade === -1 ? -1 : 0)
/** Facilidade muda a meta do serviço (o total do plano continua o mesmo). */
const multFacilidade = (i: Pick<ItemPlano, 'facilidade'>) => (facilidadeDe(i) === 1 ? 1.6 : facilidadeDe(i) === -1 ? 0.5 : 1)
/** Parte dos atendimentos que é de assinante (0 se a barbearia não tem clube). */
const parteAssinante = (ctx: Contexto) => (ctx.clube?.ativo ? entre01(Number(ctx.pctAssinantes ?? 0) / 100) : 0)
/** O assinante não compra o extra que já vem no clube. */
const inclusoParaAssinante = (i: ItemPlano, ctx: Contexto) => Boolean(ctx.clube?.ativo && i.incluso_clube && naturezaDe(i) === 'servico')
/** Quanto do preço entra, na média, numa venda: o assinante paga com desconto (o incluso só o avulso compra, cheio). */
export function fatorPreco(i: ItemPlano, ctx: Contexto = {}): number {
  const p = parteAssinante(ctx)
  if (!p || inclusoParaAssinante(i, ctx)) return 1
  return 1 - p * entre01(descontoDoAssinante(i, ctx.clube) / 100)
}
/** ≈ R$ no bolso por venda (comissão em % cai junto com o desconto; valor fixo não muda). */
export const bolsoPorVenda = (i: ItemPlano, ctx: Contexto = {}) => valorDe(i) * (i.comissao_por_pct === false ? 1 : fatorPreco(i, ctx))
/** ≈ R$ que entra na barbearia por venda. */
export const faturamentoPorVenda = (i: ItemPlano, ctx: Contexto = {}) => cheioDe(i) * fatorPreco(i, ctx)

/** Atendimentos no mês: por dia × dias de trabalho. */
export const atendimentosNoMes = (porDia: number | null | undefined, dias: number) => (porDia && porDia > 0 && dias > 0 ? Math.round(porDia * dias) : 0)

export type Situacao = {
  /** Informou pelo menos uma venda do mês passado. */
  conhecido: boolean
  rapidas: number
  taxa: number | null
  /** 1 extra rápido a cada N atendimentos (null = nenhum). */
  aCada: number | null
  /** Plano em que ele já está (null = abaixo do Fácil ou sem dados). */
  nivel: (typeof NIVEIS)[number] | null
  bolso: number
  faturamento: number
}

/**
 * Como ele está hoje, pela média de vendas por mês (`base_mes`, pode ser
 * fracionado; em branco = não sabe). `semItem` = R$ de extras que o relatório
 * não separa por serviço (conta como extra feito na hora, pelo preço médio).
 */
export function situacaoAtual(itens: ItemPlano[], atendMes: number, ctx: Contexto = {}, semItem = 0): Situacao {
  const ativos = itens.filter(daMeta)
  const n = (i: ItemPlano) => Math.max(0, Number(i.base_mes ?? 0) || 0)
  const sobra = Math.max(0, Number(semItem) || 0)
  const conhecido = sobra > 0 || ativos.some((i) => i.base_mes !== null && i.base_mes !== undefined)
  // a sobra (sem item): quantidade pelo preço médio dos extras feitos na hora; bolso pela comissão média dos serviços
  const servicos = ativos.filter((i) => naturezaDe(i) === 'servico')
  const rapidos = servicos.filter((i) => i.rapido)
  const fat = (l: ItemPlano[]) => l.reduce((t, i) => t + faturamentoPorVenda(i, ctx), 0)
  const precoMedio = rapidos.length ? fat(rapidos) / rapidos.length : 0
  const parteBolso = fat(servicos) > 0 ? servicos.reduce((t, i) => t + bolsoPorVenda(i, ctx), 0) / fat(servicos) : PARTE_DO_BARBEIRO
  const rapidas = rapidos.reduce((t, i) => t + n(i), 0) + (precoMedio > 0 ? sobra / precoMedio : 0)
  const taxa = conhecido && atendMes > 0 ? rapidas / atendMes : null
  const nivel = taxa === null ? null : ([...NIVEIS].reverse().find((nv) => taxa >= nv.taxa - 1e-9) ?? null)
  return {
    conhecido,
    rapidas: Math.round(rapidas * 10) / 10,
    taxa,
    aCada: conhecido && rapidas > 0 && atendMes > 0 ? Math.max(1, Math.round(atendMes / rapidas)) : null,
    nivel,
    bolso: Math.round(ativos.reduce((t, i) => t + n(i) * bolsoPorVenda(i, ctx), 0) + sobra * parteBolso),
    faturamento: Math.round(ativos.reduce((t, i) => t + n(i) * faturamentoPorVenda(i, ctx), 0) + sobra),
  }
}

/* Últimos meses (média de 3 meses, como o dono puxa do relatório do sistema) */

const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
/** Os `n` meses fechados antes de `hoje`, do mais antigo ao mais recente ('AAAA-MM'). */
export function ultimosMeses(hoje: string, n = 3): string[] {
  let [a, m] = anoMesDe(hoje).split('-').map(Number)
  const out: string[] = []
  for (let k = 0; k < n; k++) {
    m -= 1
    if (m < 1) {
      m = 12
      a -= 1
    }
    out.unshift(`${a}-${String(m).padStart(2, '0')}`)
  }
  return out
}
export const nomeDoMes = (anoMes: string) => NOMES_MES[Number(anoMes.slice(5, 7)) - 1] ?? anoMes

/** Valores por mês ('AAAA-MM' → número); o que o dono digitou nos últimos meses. */
export type PorMes = Record<string, number | null>
export type Historico = { atendimentos?: PorMes; extras?: PorMes; itens?: Record<string, PorMes> }

const valido = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const x = Number(v)
  return Number.isFinite(x) && x >= 0 ? x : null
}

export type BaseHistorico = {
  /** Média de atendimentos por mês (0 = não informou). */
  atendMes: number
  /** Meses com atendimentos informados (divisor das médias). */
  meses: number
  /** Itens com `base_mes` = média de vendas por mês (R$ ÷ preço); null = não informou. */
  itens: ItemPlano[]
  /** Média por item em R$. */
  reaisPorItem: Record<string, number | null>
  /** Média do total dos extras em R$ (null = não informou). */
  totalExtras: number | null
  /** R$ de extras que não estão separados por serviço. */
  semItem: number
}

/**
 * Médias dos últimos meses. Atendimentos: média dos meses informados. R$ de
 * cada item e total dos extras: soma ÷ meses com atendimentos (mês em branco
 * conta zero); linha toda em branco = não sabe.
 */
export function baseDoHistorico(itens: ItemPlano[], h: Historico | null | undefined, meses: string[], ctx: Contexto = {}): BaseHistorico {
  const at = meses.map((m) => valido(h?.atendimentos?.[m])).filter((v): v is number => v !== null && v > 0)
  const nMeses = at.length
  const atendMes = nMeses ? Math.round(at.reduce((t, v) => t + v, 0) / nMeses) : 0
  const media = (pm: PorMes | undefined): number | null => {
    const vs = meses.map((m) => valido(pm?.[m]))
    if (vs.every((v) => v === null)) return null
    const divisor = nMeses || vs.filter((v) => v !== null).length || 1
    return vs.reduce((t: number, v) => t + (v ?? 0), 0) / divisor
  }
  const reaisPorItem: Record<string, number | null> = {}
  const comBase = itens.map((i) => {
    if (i.tipo !== 'mes') return i
    const r = media(h?.itens?.[i.id])
    reaisPorItem[i.id] = r === null ? null : Math.round(r * 100) / 100
    const porVenda = faturamentoPorVenda(i, ctx)
    return { ...i, base_mes: r === null ? null : porVenda > 0 ? r / porVenda : 0 }
  })
  const totalExtras = media(h?.extras)
  const servicosComValor = comBase.filter((i) => daMeta(i) && naturezaDe(i) === 'servico').reduce((t, i) => t + (reaisPorItem[i.id] ?? 0), 0)
  return {
    atendMes,
    meses: nMeses,
    itens: comBase,
    reaisPorItem,
    totalExtras: totalExtras === null ? null : Math.round(totalExtras * 100) / 100,
    semItem: totalExtras === null ? 0 : Math.max(0, Math.round((totalExtras - servicosComValor) * 100) / 100),
  }
}

/** Plano indicado: o primeiro acima do que ele já faz (sem dados: começa pelo Fácil). */
export function planoIndicado(s: Pick<Situacao, 'taxa'> | null): NivelId {
  if (!s || s.taxa === null) return 'facil'
  return (NIVEIS.find((n) => n.taxa > (s.taxa as number) + 1e-9) ?? NIVEIS[NIVEIS.length - 1]).id
}

/** Divide `total` pelos pesos (maiores restos ganham o que sobra), mínimo 1 de cada. */
function dividir(total: number, pesos: { id: string; peso: number }[]): Record<string, number> {
  const soma = pesos.reduce((n, p) => n + p.peso, 0) || 1
  const partes = pesos.map((p, k) => {
    const q = (total * p.peso) / soma
    return { id: p.id, k, base: Math.floor(q + 1e-9), fracao: q - Math.floor(q + 1e-9) }
  })
  let falta = total - partes.reduce((n, x) => n + x.base, 0)
  for (const x of [...partes].sort((a, b) => b.fracao - a.fracao || a.k - b.k)) {
    if (falta <= 0) break
    x.base += 1
    falta -= 1
  }
  return Object.fromEntries(partes.map((x) => [x.id, Math.max(1, x.base)]))
}

/**
 * Metas de cada serviço e produto num nível, para quem atende `clientesMes` clientes.
 * Contexto (reunião): facilidade por serviço, agenda e clube de assinatura.
 */
export function simularNivel(itens: ItemPlano[], clientesMes: number, nivelId: NivelId, diasNoMes: number, baseMes: number | null, ctx: Contexto = {}): Simulacao {
  const nivel = nivelPorId(nivelId)!
  const ativos = itens.filter(daMeta)
  const servicos = ativos.filter((i) => naturezaDe(i) === 'servico')
  const produtos = ativos.filter((i) => naturezaDe(i) === 'produto')
  const rapidos = servicos.filter((i) => i.rapido)
  const p = parteAssinante(ctx)
  // o incluso no clube só se vende para o avulso
  const alcance = (i: ItemPlano) => (inclusoParaAssinante(i, ctx) ? 1 - p : 1)
  const peso = (i: ItemPlano) => pesoRapido(i) * multFacilidade(i) * alcance(i)
  const pesoBruto = rapidos.reduce((n, i) => n + pesoRapido(i) * multFacilidade(i), 0)
  const pesoTotal = rapidos.reduce((n, i) => n + peso(i), 0)
  const base = pesoBruto > 0 ? (clientesMes * pesoTotal) / pesoBruto : clientesMes
  const rapidas = Math.max(rapidos.length ? 1 : 0, Math.round(base * nivel.taxa))
  const divisor = pesoTotal || 1
  const metas: Record<string, number> = {}
  let distribuidas = 0
  rapidos.forEach((i, k) => {
    const m = k === rapidos.length - 1 ? Math.max(1, rapidas - distribuidas) : Math.max(1, Math.round((rapidas * peso(i)) / divisor))
    metas[i.id] = m
    distribuidas += m
  })
  // serviços que precisam de horário: pelo plano, pela agenda e pela facilidade dele
  const multAgenda = AGENDAS.find((a) => a.id === ctx.agenda)?.mult ?? 1
  for (const i of servicos.filter((x) => !x.rapido)) {
    const c = categoriaDe(i.titulo)
    const b = c === 'selagem' ? nivel.agenda.selagem : c === 'limpeza' ? nivel.agenda.limpeza : nivel.agenda.outro
    metas[i.id] = Math.max(1, Math.round(b * multAgenda * multFacilidade(i) * alcance(i)))
  }
  // produtos: parte dos clientes leva um produto, dividido entre eles pela facilidade (mínimo 1 de cada)
  if (produtos.length) {
    const total = Math.max(produtos.length, Math.round(clientesMes * nivel.taxaProduto))
    Object.assign(metas, dividir(total, produtos.map((i) => ({ id: i.id, peso: multFacilidade(i) }))))
  }
  const linhas = ativos.map((i) => ({ id: i.id, titulo: i.titulo, meta: metas[i.id], valor: metas[i.id] * bolsoPorVenda(i, ctx), faturamento: metas[i.id] * faturamentoPorVenda(i, ctx) }))
  const valor = Math.round(linhas.reduce((n, l) => n + l.valor, 0))
  const faturamento = Math.round(linhas.reduce((n, l) => n + l.faturamento, 0))
  const baseFat = ctx.baseFaturamento
  return {
    nivel,
    rapidas: rapidos.reduce((n, i) => n + metas[i.id], 0),
    porDia: diasNoMes ? rapidos.reduce((n, i) => n + metas[i.id], 0) / diasNoMes : 0,
    itens: linhas,
    valor,
    aMais: baseMes === null ? null : Math.round(valor - baseMes),
    faturamento,
    faturamentoAMais: baseFat === null || baseFat === undefined ? null : Math.round(faturamento - baseFat),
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
export function resumoVendasMes(itens: ItemPlano[], registros: ({ item_id: string; data: string } & ValoresRegistro)[], anoMes: string, ate: string): ResumoVendaMes[] {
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
      const ganho = Math.round(dele.reduce((n, r) => n + comissaoDoRegistro(r, i), 0) * 100) / 100
      if (i.tipo === 'mes') return { id: i.id, titulo: i.titulo, tipo: 'mes' as const, meta: Math.max(1, i.meta_mes ?? 1), feitas: dele.length, valor: ganho }
      const valia = dias.filter((d) => valeHoje({ ...i, ativo: true }, d))
      const vendidos = new Set(dele.map((r) => r.data))
      const feitas = valia.filter((d) => vendidos.has(d)).length
      return { id: i.id, titulo: i.titulo, tipo: 'dia' as const, meta: valia.length, feitas, valor: feitas * valorDe(i) }
    })
    .filter((r) => r.meta > 0 || r.feitas > 0)
}

/** Valor do plano com as metas atuais (ou com metas editadas na tela). */
export function valorDoPlano(itens: ItemPlano[], metas: Record<string, number> = {}, baseMes: number | null = null, diasNoMes = 0, ctx: Contexto = {}) {
  const ativos = itens.filter(daMeta)
  const meta = (i: ItemPlano) => Math.max(0, metas[i.id] ?? i.meta_mes ?? 0)
  const valor = Math.round(ativos.reduce((n, i) => n + meta(i) * bolsoPorVenda(i, ctx), 0))
  const faturamento = Math.round(ativos.reduce((n, i) => n + meta(i) * faturamentoPorVenda(i, ctx), 0))
  const rapidas = ativos.filter((i) => i.rapido).reduce((n, i) => n + meta(i), 0)
  return { valor, aMais: baseMes === null ? null : Math.round(valor - baseMes), rapidas, porDia: diasNoMes ? rapidas / diasNoMes : 0, faturamento }
}
