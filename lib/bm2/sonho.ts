/**
 * BARBERMETA 2.0 · meta dos sonhos do barbeiro.
 *
 * O barbeiro escolhe um objetivo (uma moto, uma viagem, a reserva da casa), o
 * valor, quanto pretende guardar por mês e vai marcando o que já guardou. O
 * BarberMeta só faz a conta do tempo que falta com esses números: não calcula
 * comissão nem salário, e não mexe em nada do mês dele.
 */

export interface Sonho {
  titulo: string
  valorAlvo: number
  guardarPorMes: number
  guardado: number
  mostrarDono: boolean
  /** Recado/apoio que o dono escreveu (ex.: "batendo o ouro em março, a casa ajuda com R$ 200"). */
  apoioDono: string | null
  atualizadoEm: string | null
}

export interface ProjecaoSonho {
  falta: number
  pct: number
  /** null quando não dá para estimar (não definiu quanto guarda por mês). */
  meses: number | null
  /** 'mês/ano' estimado, ex.: 'agosto de 2027'. */
  quando: string | null
  completo: boolean
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export function projetarSonho(s: Pick<Sonho, 'valorAlvo' | 'guardado' | 'guardarPorMes'>, hoje = new Date()): ProjecaoSonho {
  const alvo = Math.max(0, Number(s.valorAlvo) || 0)
  const guardado = Math.max(0, Number(s.guardado) || 0)
  const porMes = Math.max(0, Number(s.guardarPorMes) || 0)
  const falta = Math.max(0, Math.round((alvo - guardado) * 100) / 100)
  const pct = alvo > 0 ? Math.min(100, Math.round((guardado / alvo) * 100)) : 0
  if (falta === 0 && alvo > 0) return { falta: 0, pct: 100, meses: 0, quando: null, completo: true }
  if (porMes <= 0) return { falta, pct, meses: null, quando: null, completo: false }
  const meses = Math.ceil(falta / porMes)
  const alvoData = new Date(hoje.getFullYear(), hoje.getMonth() + meses, 1)
  return { falta, pct, meses, quando: `${MESES[alvoData.getMonth()]} de ${alvoData.getFullYear()}`, completo: false }
}

/** Valor em reais digitado ("1.200,50", "1200", "R$ 300") → número, ou null. */
export function lerReais(entrada: unknown): number | null {
  if (typeof entrada === 'number') return Number.isFinite(entrada) && entrada >= 0 ? Math.round(entrada * 100) / 100 : null
  const t = String(entrada ?? '').replace(/[R$\s]/g, '')
  if (!t) return null
  const normal = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/\.(?=\d{3}(\D|$))/g, '')
  const n = Number(normal)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

export const LIMITE_SONHO = 10_000_000

export function validarSonho(e: { titulo?: unknown; valorAlvo?: unknown; guardarPorMes?: unknown; guardado?: unknown }):
  | { ok: true; sonho: { titulo: string; valorAlvo: number; guardarPorMes: number; guardado: number } }
  | { ok: false; erro: string } {
  const titulo = String(e.titulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (titulo.length < 2) return { ok: false, erro: 'Diga qual é o sonho (ex.: Moto nova).' }
  const valorAlvo = lerReais(e.valorAlvo)
  if (!valorAlvo || valorAlvo <= 0) return { ok: false, erro: 'Coloque quanto custa o sonho.' }
  if (valorAlvo > LIMITE_SONHO) return { ok: false, erro: 'Valor alto demais.' }
  const guardarPorMes = lerReais(e.guardarPorMes) ?? 0
  const guardado = lerReais(e.guardado) ?? 0
  if (guardarPorMes > LIMITE_SONHO || guardado > LIMITE_SONHO) return { ok: false, erro: 'Valor alto demais.' }
  return { ok: true, sonho: { titulo, valorAlvo, guardarPorMes, guardado } }
}
