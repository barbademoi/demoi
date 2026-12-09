/**
 * BARBERMETA 2.0 · FASE 3 · contas puras (sem banco), testáveis.
 *
 * Clube, meta sugerida, mesmo mês do ano passado, ticket, vínculo com o
 * Tarefix/Extrafix, termômetro, elogios, loja de pontos e o diagnóstico por
 * regras. Nenhuma conta aqui calcula comissão.
 */
import type { PainelDono } from './dono'
import { reais, primeiroNome } from './formato'
import { NOMES_FAIXA } from './numeros'

// ═══════════════════════════════════════════════════════════════════════════
// DATAS
// ═══════════════════════════════════════════════════════════════════════════

function isoDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Dias entre duas datas ISO (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86_400_000)
}

/** Segunda-feira da semana da data (a semana do termômetro e do diagnóstico). */
export function segundaDaSemana(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  const dow = d.getDay() // 0 = domingo
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1))
  return isoDe(d)
}

// ═══════════════════════════════════════════════════════════════════════════
// SAÚDE DO CLUBE
// ═══════════════════════════════════════════════════════════════════════════

/** Assinante que não aparece há 21 dias está em risco; há 35, sumiu. */
export const CLUBE_DIAS_RISCO = 21
export const CLUBE_DIAS_SUMIDO = 35

export type SituacaoAssinante = 'em_dia' | 'risco' | 'sumido' | 'cancelado'

export interface Assinante {
  id: string
  nome: string
  telefone: string | null
  plano: string | null
  valor: number
  barbeiroId: string | null
  desde: string
  ultimaVisita: string | null
  status: 'ativo' | 'cancelado'
  canceladoEm: string | null
}

export function situacaoAssinante(a: Pick<Assinante, 'status' | 'ultimaVisita' | 'desde'>, hojeIso: string): { situacao: SituacaoAssinante; dias: number } {
  const ref = a.ultimaVisita ?? a.desde
  const dias = Math.max(0, diasEntre(ref, hojeIso))
  if (a.status === 'cancelado') return { situacao: 'cancelado', dias }
  if (dias >= CLUBE_DIAS_SUMIDO) return { situacao: 'sumido', dias }
  if (dias >= CLUBE_DIAS_RISCO) return { situacao: 'risco', dias }
  return { situacao: 'em_dia', dias }
}

export interface ResumoClube {
  ativos: number
  receitaMes: number
  emDia: number
  risco: number
  sumidos: number
  /** Receita mensal dos que estão em risco ou sumidos. */
  receitaEmRisco: number
  canceladosNoMes: number
  entraramNoMes: number
}

export function resumoClube(lista: Assinante[], hojeIso: string): ResumoClube {
  const inicioMes = `${hojeIso.slice(0, 7)}-01`
  const r: ResumoClube = { ativos: 0, receitaMes: 0, emDia: 0, risco: 0, sumidos: 0, receitaEmRisco: 0, canceladosNoMes: 0, entraramNoMes: 0 }
  for (const a of lista) {
    if (a.desde >= inicioMes) r.entraramNoMes++
    if (a.status === 'cancelado') {
      if (a.canceladoEm && a.canceladoEm >= inicioMes) r.canceladosNoMes++
      continue
    }
    r.ativos++
    r.receitaMes += a.valor
    const s = situacaoAssinante(a, hojeIso).situacao
    if (s === 'em_dia') r.emDia++
    else {
      if (s === 'risco') r.risco++
      else r.sumidos++
      r.receitaEmRisco += a.valor
    }
  }
  r.receitaMes = Math.round(r.receitaMes * 100) / 100
  r.receitaEmRisco = Math.round(r.receitaEmRisco * 100) / 100
  return r
}

/** Mensagem pronta para chamar de volta quem está sumindo. */
export function mensagemVolta(nomeCliente: string, nomeBarbearia: string, dias: number): string {
  const n = primeiroNome(nomeCliente)
  return dias >= CLUBE_DIAS_SUMIDO
    ? `Oi, ${n}! Aqui é da ${nomeBarbearia}. Faz ${dias} dias que você não aparece e seu plano continua valendo. Quer que eu reserve um horário essa semana?`
    : `Oi, ${n}! Aqui é da ${nomeBarbearia}. Tá na hora de dar aquele trato: quer que eu já deixe um horário separado pra você?`
}

/** Telefone brasileiro só com números, com 55 na frente (para o link do WhatsApp). */
export function telefoneWhats(tel: string | null | undefined): string | null {
  const d = String(tel ?? '').replace(/\D/g, '')
  if (d.length < 10) return null
  return d.startsWith('55') && d.length >= 12 ? d : `55${d}`
}

// ═══════════════════════════════════════════════════════════════════════════
// META SUGERIDA PARA O PRÓXIMO MÊS
// ═══════════════════════════════════════════════════════════════════════════

export interface MetaSugerida {
  base: number
  bronze: number
  prata: number
  ouro: number
  /** Quantos meses entraram na média. */
  meses: number
  usouAnoPassado: boolean
}

function arredondar(v: number, passo: number): number {
  return Math.max(passo, Math.round(v / passo) * passo)
}

/**
 * A base é a média dos meses fechados que têm valor (até 3) junto com a
 * previsão do mês atual, quando existe. Se o mesmo mês do ano passado foi
 * maior que a base (mês forte, como dezembro), puxa a base até a metade do
 * caminho. Bronze = base, prata = +10%, ouro = +20%.
 */
export function sugerirMeta(p: {
  fechados: number[]
  previsaoAtual: number | null
  mesmoMesAnoPassado: number | null
  passo: number
}): MetaSugerida | null {
  const valores = p.fechados.filter((v) => v > 0).slice(-3)
  if (p.previsaoAtual && p.previsaoAtual > 0) valores.push(p.previsaoAtual)
  if (valores.length === 0) return null
  let base = valores.reduce((s, v) => s + v, 0) / valores.length
  let usouAnoPassado = false
  if (p.mesmoMesAnoPassado && p.mesmoMesAnoPassado > base * 1.05) {
    base = (base + p.mesmoMesAnoPassado) / 2
    usouAnoPassado = true
  }
  return {
    base: Math.round(base),
    bronze: arredondar(base, p.passo),
    prata: arredondar(base * 1.1, p.passo),
    ouro: arredondar(base * 1.2, p.passo),
    meses: valores.length,
    usouAnoPassado,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// MESMO MÊS DO ANO PASSADO
// ═══════════════════════════════════════════════════════════════════════════

export interface ComparacaoAnoPassado {
  cheio: number
  /** O ano passado no mesmo ponto do mês (proporcional aos dias corridos). */
  mesmoPonto: number
  /** % de diferença do atual contra o mesmo ponto; null sem base. */
  pct: number | null
}

export function compararAnoPassado(atual: number, cheioAnoPassado: number, fatorDoMes: number): ComparacaoAnoPassado | null {
  if (!(cheioAnoPassado > 0)) return null
  const mesmoPonto = Math.round(cheioAnoPassado * Math.min(1, Math.max(0, fatorDoMes)))
  const pct = mesmoPonto > 0 ? Math.round(((atual - mesmoPonto) / mesmoPonto) * 100) : null
  return { cheio: Math.round(cheioAnoPassado), mesmoPonto, pct }
}

// ═══════════════════════════════════════════════════════════════════════════
// TICKET E PRODUTO POR ATENDIMENTO
// ═══════════════════════════════════════════════════════════════════════════

export function ticketDe(faturamento: number | null | undefined, atendimentos: number | null | undefined): number | null {
  const f = Number(faturamento) || 0
  const a = Number(atendimentos) || 0
  if (f <= 0 || a <= 0) return null
  return Math.round((f / a) * 100) / 100
}

/** Quanto entraria a mais no mês se o barbeiro tivesse o ticket da equipe (só quando está abaixo). */
export function ganhoComTicketDaEquipe(ticketDele: number | null, ticketEquipe: number | null, atendimentos: number): number {
  if (ticketDele == null || ticketEquipe == null || ticketDele >= ticketEquipe || atendimentos <= 0) return 0
  return Math.round((ticketEquipe - ticketDele) * atendimentos)
}

// ═══════════════════════════════════════════════════════════════════════════
// VÍNCULO BARBEIRO ↔ COLABORADOR (TAREFIX / EXTRAFIX)
// ═══════════════════════════════════════════════════════════════════════════

export function normalizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Liga cada barbeiro a um colaborador: primeiro o que o dono escolheu; sem
 * escolha, o nome igual; sem nome igual, o primeiro nome igual (só se for um
 * único colaborador com esse primeiro nome). Cada colaborador vai para um só.
 */
export function casarPorNome(
  barbeiros: { id: string; nome: string }[],
  colaboradores: { id: string; nome: string }[],
  escolhas: Map<string, string | null>,
): Map<string, { colaboradorId: string | null; automatico: boolean }> {
  const out = new Map<string, { colaboradorId: string | null; automatico: boolean }>()
  const usados = new Set<string>()
  for (const b of barbeiros) {
    if (escolhas.has(b.id)) {
      const c = escolhas.get(b.id) ?? null
      const valido = c && colaboradores.some((x) => x.id === c) ? c : null
      out.set(b.id, { colaboradorId: valido, automatico: false })
      if (valido) usados.add(valido)
    }
  }
  const livres = () => colaboradores.filter((c) => !usados.has(c.id))
  for (const b of barbeiros) {
    if (out.has(b.id)) continue
    const nb = normalizarNome(b.nome)
    const igual = livres().find((c) => normalizarNome(c.nome) === nb)
    if (igual) {
      out.set(b.id, { colaboradorId: igual.id, automatico: true })
      usados.add(igual.id)
    }
  }
  for (const b of barbeiros) {
    if (out.has(b.id)) continue
    const pb = normalizarNome(b.nome).split(' ')[0]
    const mesmos = livres().filter((c) => normalizarNome(c.nome).split(' ')[0] === pb)
    if (pb && mesmos.length === 1) {
      out.set(b.id, { colaboradorId: mesmos[0].id, automatico: true })
      usados.add(mesmos[0].id)
    } else {
      out.set(b.id, { colaboradorId: null, automatico: true })
    }
  }
  return out
}

// ═══════════════════════════════════════════════════════════════════════════
// ELOGIOS E TERMÔMETRO
// ═══════════════════════════════════════════════════════════════════════════

export const MOTIVOS_ELOGIO = [
  'Me ajudou num atendimento',
  'Cobriu meu horário',
  'Me ensinou uma técnica',
  'Deixou o clima leve',
  'Atendimento caprichado',
  'Organizou a bancada',
] as const

export const ELOGIOS_POR_SEMANA = 3

/** Só mostra o termômetro com 3 respostas ou mais (ninguém é identificado). */
export const TERMOMETRO_MINIMO = 3

export const ROSTOS_TERMOMETRO = [
  { nota: 1, emoji: '😞', rotulo: 'Pesada' },
  { nota: 2, emoji: '😕', rotulo: 'Difícil' },
  { nota: 3, emoji: '😐', rotulo: 'Normal' },
  { nota: 4, emoji: '🙂', rotulo: 'Boa' },
  { nota: 5, emoji: '😄', rotulo: 'Ótima' },
] as const

export interface SemanaTermometro { semana: string; respostas: number; media: number | null }

export function resumoTermometro(linhas: { semana: string; nota: number }[], minimo = TERMOMETRO_MINIMO): SemanaTermometro[] {
  const por = new Map<string, number[]>()
  for (const l of linhas) {
    const lista = por.get(l.semana) ?? []
    lista.push(l.nota)
    por.set(l.semana, lista)
  }
  return Array.from(por.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([semana, notas]) => ({
      semana,
      respostas: notas.length,
      media: notas.length >= minimo ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
    }))
}

// ═══════════════════════════════════════════════════════════════════════════
// LOJA DE PRÊMIOS
// ═══════════════════════════════════════════════════════════════════════════

/** Saldo do ciclo: pontos do ciclo menos o que já foi pedido ou entregue (recusado volta). */
export function saldoPontos(pontosDoCiclo: number, resgates: { pontos: number; status: string }[]): { usados: number; saldo: number } {
  const usados = resgates.filter((r) => r.status !== 'recusado').reduce((s, r) => s + (Number(r.pontos) || 0), 0)
  return { usados, saldo: Math.max(0, pontosDoCiclo - usados) }
}

// ═══════════════════════════════════════════════════════════════════════════
// DIAGNÓSTICO DA SEMANA POR REGRAS (quando a IA não está ligada ou falha)
// ═══════════════════════════════════════════════════════════════════════════

export interface Diagnostico { fatos: string[]; acao: string }

export function diagnosticoPorRegras(p: PainelDono): Diagnostico {
  const fatos: string[] = []
  const casa = p.casa
  const alvo = casa.situacao.proxima ?? casa.situacao.topo
  if (alvo) {
    fatos.push(
      casa.situacao.proxima
        ? `A casa está em ${reais(casa.valor)}. Faltam ${reais(casa.situacao.falta)} para o ${NOMES_FAIXA[alvo.nome]}, ${reais(casa.porDia)} por dia de trabalho.`
        : `A casa já passou do ${NOMES_FAIXA[alvo.nome]}: ${reais(casa.valor)} no mês.`,
    )
  } else {
    fatos.push(`A casa está em ${reais(casa.valor)} no mês. Ainda não tem meta da casa cadastrada.`)
  }
  if (casa.anterior > 0) {
    const d = Math.round(((casa.valor - casa.anterior) / casa.anterior) * 100)
    fatos.push(`Contra o mesmo ponto de ${casa.labelAnterior}: ${d >= 0 ? '+' : ''}${d}%.`)
  }
  const equipe = p.equipe.filter((b) => b.situacao.lista.length > 0)
  const atras = equipe.filter((b) => b.ritmo.razao < 0.85 && b.trabalho.feitos > 0).sort((a, b) => a.ritmo.razao - b.ritmo.razao)
  const lider = [...p.equipe].sort((a, b) => b.valor - a.valor)[0]
  if (lider && lider.valor > 0) fatos.push(`${primeiroNome(lider.nome)} lidera com ${reais(lider.valor)}.`)
  if (atras.length > 0) {
    const nomes = atras.slice(0, 2).map((b) => primeiroNome(b.nome)).join(' e ')
    fatos.push(`${nomes} ${atras.length > 1 ? 'estão' : 'está'} abaixo do ritmo do bronze.`)
  }
  let acao = 'Lance os números todo dia no fim do expediente: o ritmo e a previsão ficam certos.'
  if (atras.length > 0) {
    const b = atras[0]
    acao = `Converse 5 minutos com ${primeiroNome(b.nome)} hoje: faltam ${reais(b.situacao.falta)} para a próxima faixa, ${reais(b.porDia)} por dia.`
  } else if (casa.situacao.proxima) {
    acao = `Combine com a equipe uma meta de ${reais(casa.porDia)} por dia para a casa até o fim do mês.`
  }
  return { fatos: fatos.slice(0, 3), acao }
}
