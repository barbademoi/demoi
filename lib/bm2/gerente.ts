/**
 * BARBERMETA 2.0 · o gerente (regra pura, sem banco).
 *
 * Recebe o painel do dia (o mesmo do Hoje) e devolve as mensagens do gerente:
 *   - todo dia de trabalho: o resumo da manhã do dono e, para cada barbeiro,
 *     os números de ontem, o mês, a faixa e a missão do dia;
 *   - na segunda: as 3 prioridades da semana do dono e o placar da semana;
 *   - uma vez por ciclo, entre o 10º e o 20º dia: o plano de recuperação de
 *     quem está atrás e o roteiro da conversa para o dono.
 *
 * Privacidade (a mesma do 1.0): com visibilidade 'proprio' o barbeiro não vê
 * nada dos colegas; com 'posicoes' vê nome e posição, sem R$ de ninguém.
 * Nunca calcula comissão: usa o valor-base que o dono lança.
 */
import type { PainelDono, BarbeiroPainel } from './dono'
import { ganhosDoDia, NOMES_FAIXA, type NomeFaixa } from './numeros'
import { reais, pct, primeiroNome } from './formato'

export type Bloco =
  | { t: 'texto'; v: string }
  | { t: 'numeros'; itens: { rotulo: string; valor: string; tom?: 'bom' | 'ruim' }[] }
  | { t: 'lista'; titulo?: string; itens: string[] }
  | { t: 'barra'; rotulo: string; pct: number; detalhe?: string }
  | { t: 'copiar'; titulo: string; v: string }

export interface AcaoMensagem {
  rotulo: string
  /** Link (caminho relativo). */
  href?: string
  /** Ação no servidor (ex.: 'aprovar-plano'). */
  acao?: string
  principal?: boolean
}

export type TipoMensagem =
  | 'manha-dono' | 'manha-barbeiro'
  | 'semana-dono' | 'placar-barbeiro'
  | 'dia10-dono' | 'dia10-barbeiro'
  | 'plano-mes' | 'pergunta' | 'resposta'
  | 'mesa-dono' | 'lucro-dono' | 'queda-dono'
  | 'clientes-dono' | 'novos-dono' | 'clientes-barbeiro'
  | 'campanha-dono' | 'conteudo-dono' | 'carreira-dono' | 'nivel-barbeiro' | 'decisoes-dono' | 'comparacao-dono'
  | 'prova-dono' | 'mentoria-dono'

export interface MensagemGerente {
  /** 'dono' ou o id do barbeiro. */
  para: string
  tipo: TipoMensagem
  marco: string
  titulo: string
  /** Uma linha: vai no aviso do celular e na prévia. */
  corpo: string
  blocos: Bloco[]
  acoes: AcaoMensagem[]
  dados?: Record<string, unknown>
}

export type Visibilidade = 'proprio' | 'posicoes' | 'tudo'

export interface ItemCampanha { nome: string; pontos: number }

export interface EntradaGerente {
  p: PainelDono
  visibilidade: Visibilidade
  /** Prêmio de cada faixa, por barbeiro (texto que o dono escreveu). */
  premios: Map<string, Partial<Record<NomeFaixa, string | null>>>
  /** Itens da campanha de pontos que valem para oferecer (sem assinatura/feedback). */
  itensCampanha: ItemCampanha[]
  /** 0 = domingo … 6 = sábado (dia de hoje, em Brasília). */
  diaSemana: number
}

export function visibilidadeDe(v: string | null | undefined): Visibilidade {
  return v === 'proprio' ? 'proprio' : v === 'posicoes' ? 'posicoes' : 'tudo'
}

// ─── números do dia ───────────────────────────────────────────────────────

/** Quanto entrou no dia `i` do ciclo (0 se não há). */
function ganhoNoDia(curva: number[], i: number): number {
  if (i < 0 || i >= curva.length) return 0
  return ganhosDoDia(curva)[i] ?? 0
}

/** Soma do que entrou nos dias [de, ate] (inclusive), dentro do ciclo. */
function ganhoNoIntervalo(curva: number[], de: number, ate: number): number {
  const g = ganhosDoDia(curva)
  let s = 0
  for (let i = Math.max(0, de); i <= ate && i < g.length; i++) s += g[i]
  return s
}

/** O dono lançou alguém no dia `i`? (sem lançamento, "ontem R$ 0" seria mentira) */
function lancouNoDia(eq: BarbeiroPainel[], i: number): boolean {
  return i >= 0 && eq.some((b) => !!b.fotos[i])
}

/** Índice do último dia de trabalho antes de hoje (−1 se não há no ciclo). */
export function indiceOntem(p: PainelDono): number {
  const cal = p.calendario
  for (let i = cal.indiceHoje - 1; i >= 0; i--) if (cal.dias[i]?.aberto) return i
  return -1
}

function ticket(b: BarbeiroPainel): number | null {
  const fat = b.faturamento ?? null
  if (fat == null || !(b.atendimentos > 0)) return null
  return fat / b.atendimentos
}

function ticketEquipe(eq: BarbeiroPainel[]): number | null {
  let fat = 0
  let at = 0
  for (const b of eq) {
    if (b.faturamento == null || !(b.atendimentos > 0)) continue
    fat += b.faturamento
    at += b.atendimentos
  }
  return at > 0 ? fat / at : null
}

const nomeFaixa = (n: NomeFaixa | null | undefined) => (n ? NOMES_FAIXA[n] : '')

/** Quem tem meta e está abaixo do ritmo (razão < limite), do mais atrás para o menos. */
export function atrasados(eq: BarbeiroPainel[], limite = 0.9): BarbeiroPainel[] {
  return eq
    .filter((b) => b.situacao.temMeta && b.ritmo.esperado > 0 && b.ritmo.razao < limite)
    .sort((a, b) => a.ritmo.razao - b.ritmo.razao)
}

/** Quem tem meta e está no ritmo, do mais adiantado para o menos. */
function naFrente(eq: BarbeiroPainel[]): BarbeiroPainel[] {
  return eq
    .filter((b) => b.situacao.temMeta && b.ritmo.esperado > 0 && b.ritmo.razao >= 1)
    .sort((a, b) => b.ritmo.razao - a.ritmo.razao)
}

// ─── dono: resumo da manhã ───────────────────────────────────────────────

export function sugestaoDoDia(p: PainelDono, diaDoCiclo: number): string {
  const atras = atrasados(p.equipe, 0.85)
  if (atras.length > 0 && diaDoCiclo >= 5) {
    const b = atras[0]
    const faixa = nomeFaixa(b.situacao.proxima?.nome)
    return b.porDia > 0
      ? `Chame ${primeiroNome(b.nome)} para 5 minutos de conversa: são ${reais(b.porDia)} por dia para chegar ao ${faixa}.`
      : `Chame ${primeiroNome(b.nome)} para 5 minutos de conversa: está em ${pct(b.ritmo.razao * 100)} do ritmo.`
  }
  const casa = p.casa
  const feitos = p.calendario.trabalho.feitos
  const media = feitos > 0 ? casa.valor / feitos : 0
  if (casa.situacao.proxima && casa.porDia > 0 && media > 0 && casa.porDia > media * 1.15) {
    return `A casa precisa acelerar: ${reais(casa.porDia)} por dia contra ${reais(media)} de média. Puxe a venda de produtos e o clube hoje.`
  }
  const lider = p.campanha?.ativa ? p.campanha.ranking[0] : null
  if (lider && lider.pontos > 0) {
    return `Lembre a equipe da campanha: ${primeiroNome(lider.nome)} lidera com ${lider.pontos} pontos.`
  }
  const frente = naFrente(p.equipe)[0]
  if (frente) return `Elogie ${primeiroNome(frente.nome)} na frente da equipe: está acima do ritmo.`
  return 'Bom dia para ver a agenda de hoje e chamar quem está com horário vago.'
}

export function manhaDono(p: PainelDono): MensagemGerente | null {
  const cal = p.calendario
  if (cal.indiceHoje < 0 || !cal.dias[cal.indiceHoje]?.aberto) return null
  const diaDoCiclo = cal.indiceHoje + 1
  const iOntem = indiceOntem(p)
  const temOntem = lancouNoDia(p.equipe, iOntem)
  const ontem = temOntem ? ganhoNoDia(p.casa.curva, iOntem) : 0
  const casa = p.casa
  const prox = casa.situacao.proxima
  const feitos = cal.trabalho.feitos
  const media = feitos > 0 ? casa.valor / feitos : 0

  const numeros: { rotulo: string; valor: string; tom?: 'bom' | 'ruim' }[] = []
  if (temOntem) numeros.push({ rotulo: 'Ontem', valor: reais(ontem), tom: media > 0 ? (ontem >= media ? 'bom' : 'ruim') : undefined })
  numeros.push({ rotulo: 'No mês', valor: reais(casa.valor) })
  if (prox && casa.porDia > 0) numeros.push({ rotulo: `Por dia p/ ${nomeFaixa(prox.nome)}`, valor: reais(casa.porDia) })
  if (casa.projecao) numeros.push({ rotulo: 'Previsão', valor: reais(casa.projecao.esperado) })

  const blocos: Bloco[] = [{ t: 'numeros', itens: numeros }]
  if (iOntem >= 0 && !temOntem) blocos.push({ t: 'texto', v: 'Os números de ontem ainda não foram lançados. Lance para a equipe ver os pontos.' })
  if (prox) {
    blocos.push({
      t: 'barra',
      rotulo: `${nomeFaixa(prox.nome)} da casa`,
      pct: Math.min(100, casa.situacao.pctProxima),
      detalhe: `faltam ${reais(casa.situacao.falta)}`,
    })
  } else if (casa.situacao.atingida) {
    blocos.push({ t: 'texto', v: `A casa já bateu o ${nomeFaixa(casa.situacao.atingida)}. Agora é aumentar a margem.` })
  }
  const frente = naFrente(p.equipe).slice(0, 2)
  const atras = atrasados(p.equipe).slice(0, 3)
  if (frente.length) blocos.push({ t: 'lista', titulo: 'Na frente', itens: frente.map((b) => `${b.nome}: ${pct(b.ritmo.razao * 100)} do ritmo`) })
  if (atras.length) blocos.push({ t: 'lista', titulo: 'Atrás do ritmo', itens: atras.map((b) => `${b.nome}: ${pct(b.ritmo.razao * 100)} do ritmo${b.porDia > 0 ? `, precisa de ${reais(b.porDia)} por dia` : ''}`) })
  blocos.push({ t: 'texto', v: `💡 ${sugestaoDoDia(p, diaDoCiclo)}` })

  const titulo = temOntem && ontem > 0 ? `Bom dia! Ontem entraram ${reais(ontem)}` : 'Bom dia! Seu mês até aqui'
  const corpo = prox
    ? `Mês em ${reais(casa.valor)}. Para o ${nomeFaixa(prox.nome)}: ${reais(casa.porDia)} por dia.`
    : `Mês em ${reais(casa.valor)}.`
  const acoes: AcaoMensagem[] = iOntem >= 0 && !temOntem
    ? [{ rotulo: 'Lançar ontem', href: '/v2/lancar', principal: true }, { rotulo: 'Ver o Hoje', href: '/v2' }]
    : [{ rotulo: 'Ver o Hoje', href: '/v2', principal: true }]
  if (atras[0]) acoes.push({ rotulo: `Ver ${primeiroNome(atras[0].nome)}`, href: `/v2/equipe/${atras[0].id}` })
  else acoes.push({ rotulo: 'Ver a equipe', href: '/v2/equipe' })
  return { para: 'dono', tipo: 'manha-dono', marco: `manha:${cal.hojeIso}`, titulo, corpo, blocos, acoes }
}

// ─── barbeiro: números da manhã e missão do dia ─────────────────────────

export function missaoDoDia(b: BarbeiroPainel, e: { itens: ItemCampanha[]; ticketEquipe: number | null; diaDoCiclo: number }): string {
  const faixa = nomeFaixa(b.situacao.proxima?.nome)
  const falta = b.situacao.falta
  if (b.situacao.proxima && falta > 0 && b.porDia > 0 && falta <= b.porDia * 2) {
    return `Faltam só ${reais(falta)} para o ${faixa}. Dá para fechar ${falta <= b.porDia ? 'hoje' : 'até amanhã'}.`
  }
  const t = ticket(b)
  if (b.situacao.temMeta && b.ritmo.esperado > 0 && b.ritmo.razao < 0.9 && b.porDia > 0) {
    if (t && t > 0) {
      const n = Math.max(1, Math.ceil(b.porDia / t))
      return `Hoje, mire ${reais(b.porDia)}: são uns ${n} atendimentos no seu ticket de ${reais(t)}.`
    }
    return `Hoje, mire ${reais(b.porDia)} para voltar ao ritmo do ${faixa}.`
  }
  if (e.itens.length > 0) {
    const item = e.itens[e.diaDoCiclo % e.itens.length]
    return `Ofereça ${item.nome} para 3 clientes hoje. Cada um vale ${item.pontos} ${item.pontos === 1 ? 'ponto' : 'pontos'} na campanha.`
  }
  if (t && e.ticketEquipe && t < e.ticketEquipe * 0.95) {
    return `Ofereça um serviço a mais (barba, sobrancelha, hidratação) para levar seu ticket de ${reais(t)} para ${reais(e.ticketEquipe)}.`
  }
  if (b.porDia > 0) return `Você está no ritmo. Mantenha ${reais(b.porDia)} por dia e o ${faixa} vem.`
  return 'Peça para cada cliente de hoje marcar o próximo horário antes de sair.'
}

/** Ranking do mês pelo valor-base (o mesmo do Hoje). */
function rankingMes(eq: BarbeiroPainel[]): BarbeiroPainel[] {
  return [...eq].sort((a, b) => b.valor - a.valor)
}

function linhaRival(b: BarbeiroPainel, ranking: BarbeiroPainel[], vis: Visibilidade): string | null {
  if (vis === 'proprio' || ranking.length < 2) return null
  const i = ranking.findIndex((x) => x.id === b.id)
  if (i < 0) return null
  if (i === 0) return `Você está em 1º lugar no mês entre ${ranking.length}.`
  const acima = ranking[i - 1]
  const dif = Math.max(0, acima.valor - b.valor)
  return vis === 'tudo'
    ? `Você está em ${i + 1}º. ${primeiroNome(acima.nome)} está ${reais(dif)} na sua frente.`
    : `Você está em ${i + 1}º. Logo à frente: ${primeiroNome(acima.nome)}.`
}

export function manhaBarbeiro(b: BarbeiroPainel, e: EntradaGerente, extra: { ticketEquipe: number | null; ranking: BarbeiroPainel[] }): MensagemGerente | null {
  const p = e.p
  const cal = p.calendario
  if (cal.indiceHoje < 0 || !cal.dias[cal.indiceHoje]?.aberto) return null
  // Barbeiro sem meta e sem número no mês: não tem o que dizer.
  if (!b.situacao.temMeta && !(b.valor > 0)) return null
  const diaDoCiclo = cal.indiceHoje + 1
  const iOntem = indiceOntem(p)
  const temOntem = iOntem >= 0 && !!b.fotos[iOntem]
  const ontem = temOntem ? ganhoNoDia(b.curva, iOntem) : 0
  const nome = primeiroNome(b.nome)
  const s = b.situacao
  const premio = s.proxima ? e.premios.get(b.id)?.[s.proxima.nome] : null

  const numeros: { rotulo: string; valor: string; tom?: 'bom' | 'ruim' }[] = []
  if (temOntem) numeros.push({ rotulo: 'Ontem', valor: reais(ontem) })
  numeros.push({ rotulo: 'No mês', valor: reais(b.valor) })
  if (p.campanha?.ativa) numeros.push({ rotulo: 'Pontos', valor: String(b.pontos) })
  if (s.proxima && b.porDia > 0) numeros.push({ rotulo: 'Por dia', valor: reais(b.porDia) })

  const blocos: Bloco[] = [{ t: 'numeros', itens: numeros }]
  if (s.proxima) {
    blocos.push({
      t: 'barra',
      rotulo: premio ? `${nomeFaixa(s.proxima.nome)} · ${premio}` : nomeFaixa(s.proxima.nome),
      pct: Math.min(100, s.pctProxima),
      detalhe: `faltam ${reais(s.falta)}`,
    })
  } else if (s.atingida) {
    blocos.push({ t: 'texto', v: `🏆 Você já bateu o ${nomeFaixa(s.atingida)}. Agora é recorde.` })
  }
  const rival = linhaRival(b, extra.ranking, e.visibilidade)
  if (rival) blocos.push({ t: 'texto', v: rival })
  const missao = missaoDoDia(b, { itens: e.itensCampanha, ticketEquipe: extra.ticketEquipe, diaDoCiclo })
  blocos.push({ t: 'texto', v: `🎯 Missão de hoje: ${missao}` })

  const titulo = temOntem && ontem > 0 ? `Bom dia, ${nome}! Ontem: ${reais(ontem)}` : `Bom dia, ${nome}!`
  const corpo = s.proxima ? `Faltam ${reais(s.falta)} para o ${nomeFaixa(s.proxima.nome)}. ${missao}` : missao
  return {
    para: b.id,
    tipo: 'manha-barbeiro',
    marco: `manha:${cal.hojeIso}`,
    titulo,
    corpo,
    blocos,
    acoes: [{ rotulo: 'Ver meu mês', href: `/b2/${encodeURIComponent(b.codigo)}`, principal: true }],
  }
}

// ─── segunda: semana do dono e placar dos barbeiros ─────────────────────

/** Os 7 dias antes de hoje e os 7 antes deles, dentro do ciclo. */
function janelasDaSemana(p: PainelDono): { atual: [number, number]; anterior: [number, number] | null } | null {
  const h = p.calendario.indiceHoje
  if (h < 1) return null
  const atual: [number, number] = [Math.max(0, h - 7), h - 1]
  const anterior: [number, number] | null = h - 8 >= 0 ? [Math.max(0, h - 14), h - 8] : null
  return { atual, anterior }
}

export function semanaDono(p: PainelDono): MensagemGerente | null {
  const cal = p.calendario
  const jan = janelasDaSemana(p)
  if (!jan) return null
  const semana = ganhoNoIntervalo(p.casa.curva, ...jan.atual)
  const antes = jan.anterior ? ganhoNoIntervalo(p.casa.curva, ...jan.anterior) : null
  const porSemana = p.equipe
    .map((b) => ({ b, v: ganhoNoIntervalo(b.curva, ...jan.atual) }))
    .sort((x, y) => y.v - x.v)

  const prioridades: string[] = []
  const atras = atrasados(p.equipe, 0.9)
  if (atras[0]) {
    const b = atras[0]
    prioridades.push(`Conversa com ${primeiroNome(b.nome)}: está em ${pct(b.ritmo.razao * 100)} do ritmo${b.porDia > 0 ? ` e precisa de ${reais(b.porDia)} por dia` : ''}.`)
  }
  const prox = p.casa.situacao.proxima
  if (prox && p.casa.porDia > 0) {
    prioridades.push(`A casa precisa de ${reais(p.casa.porDia)} por dia de trabalho para o ${nomeFaixa(prox.nome)}. Combine isso com a equipe hoje.`)
  } else if (p.casa.situacao.atingida) {
    prioridades.push(`A casa já bateu o ${nomeFaixa(p.casa.situacao.atingida)}. Use a semana para subir o ticket com produtos.`)
  }
  if (porSemana[0] && porSemana[0].v > 0) {
    prioridades.push(`Reconheça ${primeiroNome(porSemana[0].b.nome)} no grupo: foi quem mais faturou na semana (${reais(porSemana[0].v)}).`)
  }
  if (prioridades.length < 3 && p.campanha?.ativa) prioridades.push('Lembre a equipe dos pontos da campanha e de quem está perto do prêmio.')
  if (prioridades.length < 3) prioridades.push('Veja a agenda da semana e chame clientes para os horários vagos.')

  const blocos: Bloco[] = [
    { t: 'numeros', itens: [
      { rotulo: 'Últimos 7 dias', valor: reais(semana), tom: antes != null && antes > 0 ? (semana >= antes ? 'bom' : 'ruim') : undefined },
      ...(antes != null ? [{ rotulo: '7 dias antes', valor: reais(antes) }] : []),
    ] },
    { t: 'lista', titulo: 'Suas 3 prioridades', itens: prioridades.slice(0, 3) },
  ]
  if (porSemana.length > 1) {
    blocos.push({ t: 'lista', titulo: 'Placar da semana', itens: porSemana.slice(0, 5).map((x, i) => `${i + 1}º ${x.b.nome}: ${reais(x.v)}`) })
  }
  return {
    para: 'dono',
    tipo: 'semana-dono',
    marco: `semana:${cal.hojeIso}`,
    titulo: 'Sua semana em 3 prioridades',
    corpo: prioridades[0] ?? `Semana fechou em ${reais(semana)}.`,
    blocos,
    acoes: [{ rotulo: 'Ver a equipe', href: '/v2/equipe', principal: true }, { rotulo: 'Perguntar ao gerente', href: '/v2/gerente#perguntar' }],
  }
}

export function placarBarbeiro(b: BarbeiroPainel, p: PainelDono, vis: Visibilidade): MensagemGerente | null {
  const jan = janelasDaSemana(p)
  if (!jan) return null
  const minha = ganhoNoIntervalo(b.curva, ...jan.atual)
  const antes = jan.anterior ? ganhoNoIntervalo(b.curva, ...jan.anterior) : null
  if (!(minha > 0) && !(antes && antes > 0)) return null
  const ranking = p.equipe
    .map((x) => ({ x, v: ganhoNoIntervalo(x.curva, ...jan.atual) }))
    .filter((r) => r.v > 0)
    .sort((r, s) => s.v - r.v)
  const pos = ranking.findIndex((r) => r.x.id === b.id)

  const blocos: Bloco[] = [{ t: 'numeros', itens: [
    { rotulo: 'Sua semana', valor: reais(minha), tom: antes != null && antes > 0 ? (minha >= antes ? 'bom' : 'ruim') : undefined },
    ...(antes != null ? [{ rotulo: 'Semana anterior', valor: reais(antes) }] : []),
  ] }]
  if (vis !== 'proprio' && ranking.length > 1) {
    blocos.push({
      t: 'lista',
      titulo: 'Top 3 da semana',
      itens: ranking.slice(0, 3).map((r, i) => `${i + 1}º ${primeiroNome(r.x.nome)}${vis === 'tudo' ? `: ${reais(r.v)}` : ''}${r.x.id === b.id ? ' (você)' : ''}`),
    })
    if (pos >= 3) blocos.push({ t: 'texto', v: `Você ficou em ${pos + 1}º na semana.` })
  }
  const subiu = antes != null && antes > 0 ? minha - antes : null
  const corpo = subiu == null ? `Sua semana: ${reais(minha)}.` : subiu >= 0 ? `Sua semana: ${reais(minha)}, ${reais(subiu)} a mais que a anterior.` : `Sua semana: ${reais(minha)}. Bora recuperar ${reais(-subiu)} nesta.`
  return {
    para: b.id,
    tipo: 'placar-barbeiro',
    marco: `placar:${p.calendario.hojeIso}`,
    titulo: 'Placar da semana 🏁',
    corpo,
    blocos,
    acoes: [{ rotulo: 'Ver meu mês', href: `/b2/${encodeURIComponent(b.codigo)}`, principal: true }],
  }
}

// ─── dia 10: plano de recuperação e roteiro da conversa ─────────────────

export function janelaDia10(diaDoCiclo: number): boolean {
  return diaDoCiclo >= 10 && diaDoCiclo <= 20
}

export function roteiroConversa(b: BarbeiroPainel): string {
  const nome = primeiroNome(b.nome)
  const faixa = nomeFaixa(b.situacao.proxima?.nome)
  const partes = [
    `Oi, ${nome}! Separei 5 minutos para a gente olhar o seu mês.`,
    `Até aqui você fez ${reais(b.valor)}.${b.situacao.proxima ? ` Para o ${faixa} faltam ${reais(b.situacao.falta)}${b.porDia > 0 ? `, uns ${reais(b.porDia)} por dia de trabalho` : ''}.` : ''}`,
    'O que está travando: agenda vazia, cliente que não volta ou a venda de produto?',
    'Vamos combinar uma coisa para esta semana? Eu te ajudo com o que precisar.',
  ]
  return partes.join('\n')
}

export function dia10(p: PainelDono): MensagemGerente[] {
  const cal = p.calendario
  if (cal.indiceHoje < 0) return []
  const diaDoCiclo = cal.indiceHoje + 1
  if (!janelaDia10(diaDoCiclo)) return []
  const marco = `dia10:${p.ciclo.ano}-${p.ciclo.mes}`
  const atras = atrasados(p.equipe, 0.9)
  if (atras.length === 0) return []
  const out: MensagemGerente[] = []
  for (const b of atras) {
    const faixa = nomeFaixa(b.situacao.proxima?.nome)
    const t = ticket(b)
    const acoes = [
      b.porDia > 0 ? `Meta de cada dia: ${reais(b.porDia)}${t ? ` (uns ${Math.max(1, Math.ceil(b.porDia / t))} atendimentos)` : ''}.` : 'Faça um dia forte hoje para virar o jogo.',
      'Chame 3 clientes seus que não aparecem há mais de 30 dias.',
      'Ofereça um produto ou serviço a mais em todo atendimento.',
    ]
    out.push({
      para: b.id,
      tipo: 'dia10-barbeiro',
      marco,
      titulo: `Plano para virar o mês, ${primeiroNome(b.nome)}`,
      corpo: b.situacao.proxima ? `Faltam ${reais(b.situacao.falta)} para o ${faixa}. Dá tempo.` : 'Ainda dá tempo de virar o mês.',
      blocos: [
        { t: 'barra', rotulo: `Ritmo do ${faixa}`, pct: Math.min(100, b.ritmo.razao * 100), detalhe: `${pct(b.ritmo.razao * 100)} do ritmo` },
        { t: 'lista', titulo: 'O plano', itens: acoes },
      ],
      acoes: [{ rotulo: 'Ver meu mês', href: `/b2/${encodeURIComponent(b.codigo)}`, principal: true }],
    })
  }
  out.push({
    para: 'dono',
    tipo: 'dia10-dono',
    marco,
    titulo: `${atras.length} ${atras.length === 1 ? 'barbeiro precisa' : 'barbeiros precisam'} de uma conversa`,
    corpo: `${atras.map((b) => primeiroNome(b.nome)).join(', ')} ${atras.length === 1 ? 'está' : 'estão'} abaixo do ritmo. O roteiro está pronto.`,
    blocos: [
      { t: 'lista', titulo: 'Abaixo do ritmo', itens: atras.map((b) => `${b.nome}: ${pct(b.ritmo.razao * 100)} do ritmo`) },
      ...atras.slice(0, 4).map((b): Bloco => ({ t: 'copiar', titulo: `Roteiro: ${primeiroNome(b.nome)}`, v: roteiroConversa(b) })),
      { t: 'texto', v: 'Cada pessoa da lista já recebeu um plano de recuperação no app.' },
    ],
    acoes: [{ rotulo: 'Ver a equipe', href: '/v2/equipe', principal: true }],
  })
  return out
}

// ─── o dia inteiro ───────────────────────────────────────────────────────

export function mensagensDoDia(e: EntradaGerente): MensagemGerente[] {
  const p = e.p
  const out: MensagemGerente[] = []
  const m = manhaDono(p)
  if (m) out.push(m)
  const extra = { ticketEquipe: ticketEquipe(p.equipe), ranking: rankingMes(p.equipe) }
  for (const b of p.equipe) {
    const x = manhaBarbeiro(b, e, extra)
    if (x) out.push(x)
  }
  if (e.diaSemana === 1) {
    const s = semanaDono(p)
    if (s) out.push(s)
    for (const b of p.equipe) {
      const x = placarBarbeiro(b, p, e.visibilidade)
      if (x) out.push(x)
    }
  }
  out.push(...dia10(p))
  return out
}

// ═══════════════════════════════════════════════════════════════════════════
// PLANO DO MÊS (metas sugeridas + bônus + campanha, aprovado com um toque)
// ═══════════════════════════════════════════════════════════════════════════

export interface FaixasValor { bronze: number; prata: number; ouro: number }
export interface PremiosFaixa { bronze: string; prata: string; ouro: string }

export interface EntradaPlano {
  alvo: { mes: number; ano: number }
  /** true = plano do mês que já começou (ainda sem meta). */
  mesAtual: boolean
  nomeMes: string
  rotuloBase: 'comissão' | 'faturamento'
  casa: FaixasValor | null
  equipe: { id: string; nome: string; faixas: FaixasValor | null; base: number | null }[]
  /** Prêmios que já valiam (ficam iguais no plano). */
  premiosCasa: PremiosFaixa | null
  premios: Map<string, PremiosFaixa>
  /** A campanha que será copiada (do ciclo atual), ou null. */
  campanha: { id: string; itens: ItemCampanha[]; premios: number[] } | null
  /** O alvo já tem campanha (não copia). */
  campanhaJaExiste: boolean
}

/**
 * Janela do plano: nos últimos 5 dias do ciclo, o plano é para o próximo;
 * nos 5 primeiros dias, só se o ciclo atual ainda não tem meta.
 */
export function janelaDoPlano(p: PainelDono): 'proximo' | 'atual' | null {
  const dias = p.calendario.dias
  const i = p.calendario.indiceHoje
  if (i < 0 || dias.length === 0) return null
  if (dias.length - 1 - i <= 4) return 'proximo'
  if (i <= 4) return 'atual'
  return null
}

const faixasTexto = (f: FaixasValor) => `Bronze ${reais(f.bronze)} · Prata ${reais(f.prata)} · Ouro ${reais(f.ouro)}`
const temPremio = (p: PremiosFaixa | null | undefined) => !!p && !!(p.bronze || p.prata || p.ouro)

export function planoDoMes(e: EntradaPlano): MensagemGerente | null {
  const comMeta = e.equipe.filter((x) => x.faixas)
  if (!e.casa && comMeta.length === 0) return null
  const mes = e.nomeMes
  const blocos: Bloco[] = []
  blocos.push({
    t: 'texto',
    v: `Montei as metas de ${mes} pela média dos últimos meses (${e.rotuloBase}). Bronze é o ritmo de sempre, Prata +10% e Ouro +20%.`,
  })
  if (e.casa) {
    blocos.push({
      t: 'numeros',
      itens: [
        { rotulo: 'Casa · Bronze', valor: reais(e.casa.bronze) },
        { rotulo: 'Casa · Prata', valor: reais(e.casa.prata) },
        { rotulo: 'Casa · Ouro', valor: reais(e.casa.ouro) },
      ],
    })
  }
  if (comMeta.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Meta de cada barbeiro',
      itens: comMeta.map((x) => `${primeiroNome(x.nome)}: ${faixasTexto(x.faixas!)}`),
    })
  }
  const semHistorico = e.equipe.filter((x) => !x.faixas)
  if (semHistorico.length) {
    blocos.push({ t: 'texto', v: `Sem histórico para sugerir: ${semHistorico.map((x) => primeiroNome(x.nome)).join(', ')}. Ajuste à mão depois.` })
  }
  // Bônus: os prêmios que já existiam continuam.
  const comPremio = comMeta.filter((x) => temPremio(e.premios.get(x.id)))
  if (temPremio(e.premiosCasa) || comPremio.length) {
    const itens: string[] = []
    if (temPremio(e.premiosCasa)) {
      const p = e.premiosCasa!
      itens.push(`Casa: ${[p.bronze && `Bronze ${p.bronze}`, p.prata && `Prata ${p.prata}`, p.ouro && `Ouro ${p.ouro}`].filter(Boolean).join(' · ')}`)
    }
    for (const x of comPremio.slice(0, 8)) {
      const p = e.premios.get(x.id)!
      itens.push(`${primeiroNome(x.nome)}: ${[p.bronze && `Bronze ${p.bronze}`, p.prata && `Prata ${p.prata}`, p.ouro && `Ouro ${p.ouro}`].filter(Boolean).join(' · ')}`)
    }
    blocos.push({ t: 'lista', titulo: 'Bônus de cada faixa (continuam iguais)', itens })
  } else {
    blocos.push({ t: 'texto', v: 'Ainda não há bônus nas faixas. Um prêmio por faixa (ex.: Ouro = R$ 100) faz a equipe correr atrás. Dá para pôr em "Ajustar antes".' })
  }
  if (!e.campanhaJaExiste && e.campanha && e.campanha.itens.length) {
    blocos.push({
      t: 'lista',
      titulo: `Campanha de pontos continua em ${mes}`,
      itens: [
        ...e.campanha.itens.slice(0, 6).map((i) => `${i.nome}: ${i.pontos} ${i.pontos === 1 ? 'ponto' : 'pontos'}`),
        ...(e.campanha.premios.length ? [`Prêmios: ${e.campanha.premios.slice(0, 3).map((v, k) => `${k + 1}º ${reais(v)}`).join(' · ')}`] : []),
      ],
    })
  }
  const titulo = e.mesAtual ? `${mes[0].toUpperCase()}${mes.slice(1)} ainda está sem meta` : `Plano de ${mes} pronto para aprovar`
  const corpo = e.casa
    ? `Casa: Bronze ${reais(e.casa.bronze)}, Ouro ${reais(e.casa.ouro)}. ${comMeta.length} barbeiros com meta. Aprove com um toque.`
    : `${comMeta.length} barbeiros com meta sugerida. Aprove com um toque.`
  return {
    para: 'dono',
    tipo: 'plano-mes',
    marco: `plano:${e.alvo.ano}-${e.alvo.mes}`,
    titulo,
    corpo,
    blocos,
    acoes: [
      { rotulo: 'Aprovar o plano', acao: 'aprovar-plano', principal: true },
      { rotulo: 'Ajustar antes', href: `/v2/metas/editar?mes=${e.alvo.mes}&ano=${e.alvo.ano}&usar=sugestao` },
    ],
    dados: {
      alvo: e.alvo,
      casa: e.casa,
      equipe: comMeta.map((x) => ({ id: x.id, ...x.faixas! })),
      campanhaOrigem: !e.campanhaJaExiste && e.campanha ? e.campanha.id : null,
    },
  }
}
