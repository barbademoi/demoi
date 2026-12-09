/** Formatos do BarberMeta 2.0. Puros: servem no servidor e no navegador. */

const BRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
const BRL2 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const NUM1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** "R$ 23.045" — sem centavos, para os números grandes. */
export function reais(v: number): string {
  return BRL0.format(Math.round(Number.isFinite(v) ? v : 0)).replace(/ /g, ' ')
}

/** "R$ 1.104,30" — com centavos, para o que o dono digitou. */
export function reaisCentavos(v: number): string {
  return BRL2.format(Number.isFinite(v) ? v : 0).replace(/ /g, ' ')
}

/** "R$ 23 mil", "R$ 1,2 mil", "R$ 870" — para eixos e etiquetas curtas. */
export function reaisCurto(v: number): string {
  const a = Math.abs(v)
  const sinal = v < 0 ? '−' : ''
  if (a >= 1_000_000) return `${sinal}R$ ${NUM1.format(a / 1_000_000)} mi`
  if (a >= 10_000) return `${sinal}R$ ${Math.round(a / 1000)} mil`
  if (a >= 1000) return `${sinal}R$ ${NUM1.format(a / 1000)} mil`
  return `${sinal}R$ ${Math.round(a)}`
}

/** "73%" (arredonda para baixo: 99,6% não é 100%). */
export function pct(v: number): string {
  if (!Number.isFinite(v)) return '0%'
  return `${Math.floor(v)}%`
}

/** "+12%" / "−8%" para variação. */
export function variacao(atual: number, anterior: number): string | null {
  if (!(anterior > 0)) return null
  const v = ((atual - anterior) / anterior) * 100
  const r = Math.round(v)
  if (r === 0) return '0%'
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}%`
}

/** Primeiro nome ("Gustavo Matias" → "Gustavo"). */
export function primeiroNome(nome: string): string {
  return (nome ?? '').trim().split(/\s+/)[0] ?? ''
}

/** Lê o que o dono digitou: "1.104,30", "1104.30", "1104,3", "R$ 1.104". */
export function lerReais(texto: string): number | null {
  const t = (texto ?? '').replace(/[^\d.,-]/g, '').trim()
  if (!t) return null
  let n: string
  const v = t.lastIndexOf(',')
  const p = t.lastIndexOf('.')
  const pontos = (t.match(/\./g) ?? []).length
  if (v > -1 && p > -1) {
    // os dois: o último é o separador decimal
    n = v > p ? t.replace(/\./g, '').replace(/,/g, '.') : t.replace(/,/g, '')
  } else if (v > -1) {
    // só vírgula: é o decimal do português
    n = t.replace(/,/g, '.')
  } else if (pontos > 1) {
    // "1.104.300": pontos de milhar
    n = t.replace(/\./g, '')
  } else if (pontos === 1) {
    // "1.104" é milhar; "1104.3" e "1104.30" são decimal
    n = t.length - p - 1 === 3 ? t.replace('.', '') : t
  } else {
    n = t
  }
  const x = Number(n)
  return Number.isFinite(x) && x >= 0 ? Math.round(x * 100) / 100 : null
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** "terça, 9 de dezembro" de um 'YYYY-MM-DD'. */
export function dataPorExtenso(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`
}

/** "9 dez" de um 'YYYY-MM-DD'. */
export function dataCurta(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return `${d.getDate()} ${MESES[d.getMonth()].slice(0, 3)}`
}

/** "dezembro" do número do mês. */
export function nomeDoMes(mes: number): string {
  return MESES[(mes - 1 + 12) % 12]
}

const HORA_BR = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })
const DIA_BR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })

/** 'YYYY-MM-DD' de um instante, no horário de Brasília. */
export function diaBrasilia(instante: Date): string {
  return DIA_BR.format(instante)
}

/** "hoje às 14:32", "ontem às 18:05", "3 dez às 10:00" (horário de Brasília). */
export function quandoFoi(isoInstante: string | null | undefined, agora: Date = new Date()): string | null {
  if (!isoInstante) return null
  const d = new Date(isoInstante)
  if (Number.isNaN(d.getTime())) return null
  const dia = diaBrasilia(d)
  const hoje = diaBrasilia(agora)
  const ontem = diaBrasilia(new Date(agora.getTime() - 86_400_000))
  const hora = HORA_BR.format(d)
  if (dia === hoje) return `hoje às ${hora}`
  if (dia === ontem) return `ontem às ${hora}`
  return `${dataCurta(dia)} às ${hora}`
}
