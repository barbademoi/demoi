/**
 * BARBERMETA 2.0 · temporadas da equipe.
 *
 * Um desafio curto (2 a 4 semanas) com prêmio, criado pelo dono. Conta o que
 * cada barbeiro somou DENTRO da temporada, a partir das fotos diárias do
 * acumulado (lancamentos_diarios). Duas formas de contar:
 *   - 'valor'    → quem somou mais no período;
 *   - 'evolucao' → quem mais cresceu contra o próprio ritmo de antes (o mesmo
 *                  número de dias logo antes da temporada). Dá chance a quem
 *                  está começando.
 * O valor é o que o dono lança (comissão ou faturamento). Nada é calculado.
 */

export type MetricaTemporada = 'valor' | 'evolucao'

export interface Temporada {
  id: string
  nome: string
  inicio: string
  fim: string
  metrica: MetricaTemporada
  premio: string | null
}

export const DURACOES_TEMPORADA = [14, 21, 28] as const

/** Dias entre duas datas ISO, contando as duas pontas. */
export function diasNoIntervalo(inicio: string, fim: string): number {
  const a = new Date(`${inicio}T12:00:00`).getTime()
  const b = new Date(`${fim}T12:00:00`).getTime()
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1)
}

export function somarDias(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Ganho de cada dia a partir das fotos do acumulado. Quando o acumulado cai
 * para menos da metade, virou o ciclo (zera no começo do mês): o ganho do dia
 * é a foto. Uma queda pequena é correção do dono: o dia não soma nada.
 */
export function ganhosDiarios(fotos: Map<string, number>): Map<string, number> {
  const dias = Array.from(fotos.keys()).sort()
  const ganhos = new Map<string, number>()
  let anterior = 0
  for (const d of dias) {
    const v = Math.max(0, Number(fotos.get(d)) || 0)
    if (v >= anterior) ganhos.set(d, v - anterior)
    else ganhos.set(d, v < anterior * 0.5 ? v : 0)
    anterior = v
  }
  return ganhos
}

export function somaNoIntervalo(ganhos: Map<string, number>, inicio: string, fim: string): number {
  let s = 0
  ganhos.forEach((v, d) => { if (d >= inicio && d <= fim) s += v })
  return Math.round(s * 100) / 100
}

export interface LinhaTemporada {
  id: string
  nome: string
  foto: string | null
  valor: number
  /** Mesmo número de dias logo antes da temporada. */
  antes: number
  /** % de crescimento contra o "antes"; null sem base. */
  evolucao: number | null
  posicao: number
}

export function rankingTemporada(
  t: Pick<Temporada, 'inicio' | 'fim' | 'metrica'>,
  pessoas: { id: string; nome: string; foto: string | null; fotos: Map<string, number> }[],
  hojeIso: string,
): LinhaTemporada[] {
  const fimContado = hojeIso < t.fim ? hojeIso : t.fim
  const dias = diasNoIntervalo(t.inicio, fimContado)
  const antesFim = somarDias(t.inicio, -1)
  const antesInicio = somarDias(t.inicio, -Math.max(1, dias))
  const linhas = pessoas.map((p) => {
    const g = ganhosDiarios(p.fotos)
    const valor = somaNoIntervalo(g, t.inicio, fimContado)
    const antes = somaNoIntervalo(g, antesInicio, antesFim)
    const evolucao = antes > 0 ? Math.round(((valor - antes) / antes) * 100) : null
    return { id: p.id, nome: p.nome, foto: p.foto, valor, antes, evolucao, posicao: 0 }
  })
  const chave = (l: LinhaTemporada) => (t.metrica === 'evolucao' ? (l.evolucao ?? (l.valor > 0 ? 100 : -Infinity)) : l.valor)
  linhas.sort((a, b) => chave(b) - chave(a) || b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'))
  linhas.forEach((l, i) => { l.posicao = i + 1 })
  return linhas
}

export function estadoTemporada(t: Pick<Temporada, 'inicio' | 'fim'>, hojeIso: string): { fase: 'antes' | 'rolando' | 'acabou'; diasRestantes: number; diasTotal: number; diasPassados: number } {
  const diasTotal = diasNoIntervalo(t.inicio, t.fim)
  if (hojeIso < t.inicio) return { fase: 'antes', diasRestantes: diasTotal, diasTotal, diasPassados: 0 }
  if (hojeIso > t.fim) return { fase: 'acabou', diasRestantes: 0, diasTotal, diasPassados: diasTotal }
  const diasPassados = diasNoIntervalo(t.inicio, hojeIso)
  return { fase: 'rolando', diasRestantes: diasTotal - diasPassados, diasTotal, diasPassados }
}

export function validarTemporada(e: { nome?: unknown; inicio?: unknown; duracao?: unknown; metrica?: unknown; premio?: unknown }, hojeIso: string):
  | { ok: true; t: Omit<Temporada, 'id'> }
  | { ok: false; erro: string } {
  const nome = String(e.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 50)
  if (nome.length < 2) return { ok: false, erro: 'Dê um nome para a temporada (ex.: Desafio de Natal).' }
  const inicio = String(e.inicio ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return { ok: false, erro: 'Escolha o dia de início.' }
  if (inicio < somarDias(hojeIso, -7)) return { ok: false, erro: 'O início pode ser no máximo 7 dias atrás.' }
  if (inicio > somarDias(hojeIso, 60)) return { ok: false, erro: 'O início pode ser no máximo daqui a 60 dias.' }
  const duracao = Number(e.duracao)
  if (!(DURACOES_TEMPORADA as readonly number[]).includes(duracao)) return { ok: false, erro: 'Escolha 2, 3 ou 4 semanas.' }
  const metrica: MetricaTemporada = e.metrica === 'evolucao' ? 'evolucao' : 'valor'
  const premio = String(e.premio ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || null
  return { ok: true, t: { nome, inicio, fim: somarDias(inicio, duracao - 1), metrica, premio } }
}
