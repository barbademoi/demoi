import { NOMES_DIAS_CURTOS, dataCurta, diaDaSemana, fimDoMes, somarDias } from '@/lib/tarefix/datas'

/**
 * REPETIÇÃO DAS TAREFAS (regras puras, usadas no servidor e na tela).
 *
 * - semanal (padrão, igual sempre foi): nos dias da semana marcados.
 * - quinzenal: a cada 2 semanas, nos dias marcados ("terça sim, terça não"),
 *   contando a partir da semana de `base`.
 * - mensal_dia: todo mês nos dias escolhidos (1..31; -1 = último dia). Dia 31
 *   em mês de 30 cai no último dia. "Dia 1 e 15" é a quinzena por data.
 * - mensal_posicao: 1ª, 2ª, 3ª, 4ª ou última <dia da semana> do mês.
 *
 * Fora do semanal, cada data da regra é uma OCORRÊNCIA:
 * - se cair em dia sem expediente (folga do colaborador ou dia fora dos "dias
 *   de trabalho"), começa no próximo dia de trabalho;
 * - com prazo, fica na tela até ser feita, por `prazo_dias` dias depois do
 *   início. Enquanto está no prazo e não foi feita, não conta no % do dia
 *   (a tarefa "anda" para o dia seguinte); passou do prazo, conta como não feita.
 */

export type Repeticao =
  | { tipo: 'semanal' }
  | { tipo: 'quinzenal'; base: string }
  | { tipo: 'mensal_dia'; dias: number[] }
  | { tipo: 'mensal_posicao'; semana: number; dia: number }

export type TipoRepeticao = Repeticao['tipo']
export type Selo = 'mes' | 'quinzena'

export type ModeloRepete = {
  dias_semana: number[]
  repeticao?: unknown
  prazo_dias?: number | null
  inicio?: string | null
  fim?: string | null
}

export type Ocorrencia = { nominal: string; inicio: string; fim: string }

export const SEMANAL: Repeticao = { tipo: 'semanal' }
/** Prazo máximo (dias depois do início). */
export const PRAZO_MAXIMO = 6
/** Até quantos dias a ocorrência pode "andar" procurando um dia de trabalho. */
const BUSCA_DIA_DE_TRABALHO = 14
const ISO = /^\d{4}-\d{2}-\d{2}$/

/** Lê a coluna `repeticao` (jsonb). Qualquer coisa inválida vira semanal. */
export function lerRepeticao(bruto: unknown): Repeticao {
  if (!bruto || typeof bruto !== 'object') return SEMANAL
  const r = bruto as Record<string, unknown>
  if (r.tipo === 'quinzenal' && typeof r.base === 'string' && ISO.test(r.base)) return { tipo: 'quinzenal', base: r.base }
  if (r.tipo === 'mensal_dia' && Array.isArray(r.dias)) {
    const dias = Array.from(new Set(r.dias.map(Number).filter((d) => Number.isInteger(d) && ((d >= 1 && d <= 31) || d === -1)))).sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b))
    if (dias.length) return { tipo: 'mensal_dia', dias }
  }
  if (r.tipo === 'mensal_posicao') {
    const semana = Number(r.semana)
    const dia = Number(r.dia)
    if ([1, 2, 3, 4, -1].includes(semana) && Number.isInteger(dia) && dia >= 0 && dia <= 6) return { tipo: 'mensal_posicao', semana, dia }
  }
  return SEMANAL
}

export const ehSemanal = (m: { repeticao?: unknown }) => lerRepeticao(m.repeticao).tipo === 'semanal'

/** Prazo salvo, limitado ao que a regra permite (0 no semanal). */
export function prazoDe(m: ModeloRepete): number {
  const r = lerRepeticao(m.repeticao)
  if (r.tipo === 'semanal') return 0
  const p = Math.floor(Number(m.prazo_dias) || 0)
  return Math.max(0, Math.min(p, prazoMaximo(r, m.dias_semana)))
}

export function seloDe(r: Repeticao): Selo | null {
  if (r.tipo === 'semanal') return null
  if (r.tipo === 'quinzenal') return 'quinzena'
  if (r.tipo === 'mensal_dia' && r.dias.length === 2) return 'quinzena'
  return 'mes'
}

/* ------------------------------------------------------------------ */
/* Datas da regra                                                      */
/* ------------------------------------------------------------------ */

const diaEpoca = (d: string) => {
  const [a, m, dd] = d.split('-').map(Number)
  return Math.round(Date.UTC(a, m - 1, dd) / 86_400_000)
}

function mesesEntre(de: string, ate: string): string[] {
  const out: string[] = []
  let [a, m] = de.slice(0, 7).split('-').map(Number)
  const fim = ate.slice(0, 7)
  for (let i = 0; i < 1200; i++) {
    const am = `${a}-${String(m).padStart(2, '0')}`
    if (am > fim) break
    out.push(am)
    m++
    if (m > 12) {
      m = 1
      a++
    }
  }
  return out
}

/** Dia N (1..31, ou -1 = último) do mês 'AAAA-MM'. Dia maior que o mês = último dia. */
export function diaDoMes(anoMes: string, n: number): string {
  const ultimo = fimDoMes(anoMes)
  if (n === -1 || n >= Number(ultimo.slice(8))) return ultimo
  return `${anoMes}-${String(n).padStart(2, '0')}`
}

/** k-ésima (1..4, ou -1 = última) <dia da semana> do mês. */
export function posicaoNoMes(anoMes: string, semana: number, dia: number): string {
  if (semana === -1) {
    const ultimo = fimDoMes(anoMes)
    return somarDias(ultimo, -((diaDaSemana(ultimo) - dia + 7) % 7))
  }
  const primeiro = `${anoMes}-01`
  return somarDias(primeiro, ((dia - diaDaSemana(primeiro) + 7) % 7) + 7 * (semana - 1))
}

/** Semana "que vale" da quinzena: conta de 2 em 2 a partir do domingo da semana de `base`. */
export function semanaDaQuinzena(base: string, d: string): boolean {
  const domingoBase = diaEpoca(base) - diaDaSemana(base)
  const semanas = Math.floor((diaEpoca(d) - domingoBase) / 7)
  return ((semanas % 2) + 2) % 2 === 0
}

/** Datas da regra entre `de` e `ate` (inclusive), sem olhar folga nem período. */
export function datasDaRegra(r: Repeticao, diasSemana: number[], de: string, ate: string): string[] {
  if (de > ate) return []
  if (r.tipo === 'semanal' || r.tipo === 'quinzenal') {
    const out: string[] = []
    for (let d = de; d <= ate; d = somarDias(d, 1)) {
      if (!diasSemana.includes(diaDaSemana(d))) continue
      if (r.tipo === 'quinzenal' && !semanaDaQuinzena(r.base, d)) continue
      out.push(d)
    }
    return out
  }
  const set = new Set<string>()
  for (const am of mesesEntre(de, ate)) {
    if (r.tipo === 'mensal_dia') for (const n of r.dias) set.add(diaDoMes(am, n))
    else set.add(posicaoNoMes(am, r.semana, r.dia))
  }
  return Array.from(set)
    .filter((d) => d >= de && d <= ate)
    .sort()
}

/** Menor distância (em dias) entre duas datas seguidas da regra. */
function menorIntervalo(r: Repeticao, diasSemana: number[]): number {
  const datas = datasDaRegra(r.tipo === 'quinzenal' ? { tipo: 'quinzenal', base: '2026-01-04' } : r, diasSemana, '2026-01-01', '2027-12-31')
  let menor = Infinity
  for (let i = 1; i < datas.length; i++) menor = Math.min(menor, diaEpoca(datas[i]) - diaEpoca(datas[i - 1]))
  return menor
}

/** Maior prazo possível sem uma ocorrência encostar na seguinte. */
export function prazoMaximo(r: Repeticao, diasSemana: number[]): number {
  if (r.tipo === 'semanal') return 0
  const intervalo = menorIntervalo(r, diasSemana)
  if (!Number.isFinite(intervalo)) return PRAZO_MAXIMO
  return Math.max(0, Math.min(PRAZO_MAXIMO, intervalo - 1))
}

/* ------------------------------------------------------------------ */
/* Ocorrências (início no dia de trabalho + prazo)                      */
/* ------------------------------------------------------------------ */

/**
 * Dia de trabalho para a ocorrência: não é folga, e
 * - mensal: está nos "dias de trabalho" marcados (dias_semana);
 * - quinzenal: qualquer dia menos domingo (a não ser que domingo esteja marcado).
 */
export function ehDiaDeTrabalho(r: Repeticao, diasSemana: number[], d: string, folgas: Set<string>): boolean {
  if (folgas.has(d)) return false
  const dow = diaDaSemana(d)
  if (r.tipo === 'quinzenal') return dow !== 0 || diasSemana.includes(0)
  return diasSemana.includes(dow)
}

function valeNoPeriodo(m: { inicio?: string | null; fim?: string | null }, d: string) {
  return !(m.inicio && d < m.inicio) && !(m.fim && d > m.fim)
}

/**
 * Ocorrências cuja janela [início, fim] encosta em [de, ate]. Janela de uma
 * não invade a da seguinte (a anterior termina um dia antes; se as duas
 * começariam no mesmo dia, fica só a mais nova).
 */
export function ocorrencias(m: ModeloRepete, de: string, ate: string, folgas: Set<string> = new Set()): Ocorrencia[] {
  const r = lerRepeticao(m.repeticao)
  if (r.tipo === 'semanal') return []
  const prazo = prazoDe(m)
  const folga = BUSCA_DIA_DE_TRABALHO + prazo + 1
  const nominais = datasDaRegra(r, m.dias_semana, somarDias(de, -folga), somarDias(ate, folga)).filter((d) => valeNoPeriodo(m, d))
  const lista: Ocorrencia[] = []
  for (const nominal of nominais) {
    let inicio: string | null = null
    for (let i = 0; i <= BUSCA_DIA_DE_TRABALHO; i++) {
      const d = somarDias(nominal, i)
      if (ehDiaDeTrabalho(r, m.dias_semana, d, folgas)) {
        inicio = d
        break
      }
    }
    if (inicio) lista.push({ nominal, inicio, fim: somarDias(inicio, prazo) })
  }
  const sem: Ocorrencia[] = []
  for (let i = 0; i < lista.length; i++) {
    const o = { ...lista[i] }
    const prox = lista[i + 1]
    if (prox && prox.inicio <= o.inicio) continue
    if (prox && o.fim >= prox.inicio) o.fim = somarDias(prox.inicio, -1)
    sem.push(o)
  }
  return sem.filter((o) => o.inicio <= ate && o.fim >= de)
}

/** Próximas datas (início de cada ocorrência) a partir de `desde`, para mostrar no editor. */
export function proximasDatas(m: ModeloRepete, desde: string, quantas = 3, folgas: Set<string> = new Set()): string[] {
  const r = lerRepeticao(m.repeticao)
  if (r.tipo === 'semanal') return []
  const fim = somarDias(desde, 400)
  return ocorrencias(m, desde, fim, folgas)
    .map((o) => o.inicio)
    .filter((d) => d >= desde)
    .slice(0, quantas)
}

/**
 * A tarefa aparece neste dia? (para previsões e agenda, sem prazo: só o
 * início de cada ocorrência). Semanal: dia da semana + período.
 */
export function apareceNoDia(m: ModeloRepete, d: string, folgas: Set<string> = new Set()): boolean {
  const r = lerRepeticao(m.repeticao)
  if (r.tipo === 'semanal') return m.dias_semana.includes(diaDaSemana(d)) && valeNoPeriodo(m, d)
  return ocorrencias(m, d, d, folgas).some((o) => o.inicio === d)
}

/**
 * Tarefa com prazo ainda aberto e não feita: não conta no % do dia em que
 * está (ela anda para o dia seguinte). Passou do prazo, conta.
 */
export function aindaNoPrazo(t: { status: string; data?: string | null; prazo_ate?: string | null }, hoje: string): boolean {
  return t.status !== 'feita' && t.status !== 'adiada' && Boolean(t.prazo_ate && t.data && t.prazo_ate > t.data && t.prazo_ate >= hoje)
}

/* ------------------------------------------------------------------ */
/* Textos                                                              */
/* ------------------------------------------------------------------ */

const ORDINAL: Record<number, string> = { 1: '1ª', 2: '2ª', 3: '3ª', 4: '4ª', [-1]: 'última' }
const DIA_LONGO = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/** "Seg, Qua, Sex" / "Todos os dias" / "Seg a Sáb" */
export function listaDias(dias: number[]): string {
  const d = [...dias].sort()
  if (d.length === 7) return 'Todos os dias'
  if (d.length === 0) return 'Nenhum dia'
  if (d.join() === '1,2,3,4,5,6') return 'Seg a Sáb'
  if (d.join() === '1,2,3,4,5') return 'Seg a Sex'
  return d.map((i) => NOMES_DIAS_CURTOS[i]).join(', ')
}

const juntar = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`)

/** "dia 5" · "dias 1 e 15" · "último dia" · "dia 1 e último dia" */
export function textoDiasDoMes(dias: number[]): string {
  const numeros = dias.filter((d) => d !== -1)
  const partes: string[] = []
  if (numeros.length) partes.push(`${numeros.length > 1 ? 'dias' : 'dia'} ${juntar(numeros.map(String))}`)
  if (dias.includes(-1)) partes.push('último dia')
  return partes.join(' e ')
}

export function textoPosicao(semana: number, dia: number): string {
  const nome = DIA_LONGO[dia]
  const ordinal = ORDINAL[semana] ?? `${semana}ª`
  // "1º sábado / último domingo": sábado e domingo são masculinos
  const masc = dia === 0 || dia === 6
  return `${masc ? ordinal.replace('ª', 'º').replace('última', 'último') : ordinal} ${nome}`
}

export function textoPrazo(prazo: number): string | null {
  if (prazo <= 0) return null
  return `prazo de ${prazo + 1} dias`
}

/** Resumo do editor: "Seg a Sáb" · "A cada 2 semanas: Ter" · "Todo mês, dias 1 e 15" · "Todo mês, 1ª segunda". */
export function resumoRepeticao(m: ModeloRepete): string {
  const r = lerRepeticao(m.repeticao)
  const prazo = textoPrazo(prazoDe(m))
  let base: string
  if (r.tipo === 'semanal') return listaDias(m.dias_semana)
  if (r.tipo === 'quinzenal') base = `A cada 2 semanas: ${listaDias(m.dias_semana)}`
  else if (r.tipo === 'mensal_dia') base = `Todo mês, ${textoDiasDoMes(r.dias)}`
  else base = `Todo mês, ${textoPosicao(r.semana, r.dia)}`
  return prazo ? `${base} · ${prazo}` : base
}

export const NOME_SELO: Record<Selo, string> = { mes: 'Do mês', quinzena: 'Da quinzena' }

/** "até hoje" · "até amanhã" · "até sex, 05/12" */
export function textoAte(prazoAte: string, hoje: string): string {
  if (prazoAte === hoje) return 'até hoje'
  if (prazoAte === somarDias(hoje, 1)) return 'até amanhã'
  return `até ${NOMES_DIAS_CURTOS[diaDaSemana(prazoAte)].toLowerCase()}, ${dataCurta(prazoAte)}`
}

/** Texto do selo na tela: "Do mês" · "Da quinzena · até amanhã". */
export function textoSelo(t: { selo?: string | null; prazo_ate?: string | null }, hoje: string): string | null {
  if (t.selo !== 'mes' && t.selo !== 'quinzena') return null
  const nome = NOME_SELO[t.selo]
  // prazo_ate só existe em tarefa com prazo; num dia que já passou, não fala de prazo
  if (t.prazo_ate && t.prazo_ate >= hoje) return `${nome} · ${textoAte(t.prazo_ate, hoje)}`
  return nome
}

/* ------------------------------------------------------------------ */
/* Lembrete na véspera                                                 */
/* ------------------------------------------------------------------ */

export type ComecaNoDia = { titulo: string; selo: Selo; fim: string; inicio: string }

/** Quinzenais/mensais que começam em `dia` (já com folga e dias de trabalho). */
export function comecamNoDia(modelos: (ModeloRepete & { titulo: string })[], dia: string, folgas: Set<string> = new Set()): ComecaNoDia[] {
  const out: ComecaNoDia[] = []
  for (const m of modelos) {
    const selo = seloDe(lerRepeticao(m.repeticao))
    if (!selo) continue
    const o = ocorrencias(m, dia, dia, folgas).find((x) => x.inicio === dia)
    if (o) out.push({ titulo: m.titulo, selo, inicio: o.inicio, fim: o.fim })
  }
  return out
}

/** "Amanhã: Inventário do mês" · "Tarefa do mês · dá para fazer até sex, 05/12." */
export function textoVespera(itens: ComecaNoDia[]): { titulo: string; corpo: string } {
  const prazo = (i: ComecaNoDia) =>
    i.fim > i.inicio ? `dá para fazer até ${NOMES_DIAS_CURTOS[diaDaSemana(i.fim)].toLowerCase()}, ${dataCurta(i.fim)}` : 'é só amanhã'
  if (itens.length === 1) {
    const i = itens[0]
    return { titulo: `Amanhã: ${i.titulo}`, corpo: `Tarefa ${i.selo === 'mes' ? 'do mês' : 'da quinzena'} · ${prazo(i)}.` }
  }
  const nomes = itens.slice(0, 2).map((i) => `“${i.titulo}”`)
  const resto = itens.length - nomes.length
  return {
    titulo: `Amanhã: ${itens.length} tarefas do mês e da quinzena`,
    corpo: `${juntar(resto > 0 ? [...nomes, `mais ${resto}`] : nomes)}. Já se programe.`,
  }
}
