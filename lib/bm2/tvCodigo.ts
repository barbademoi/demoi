/**
 * BarberMeta 2.0 · conectar a TV por código.
 *
 * A TV pede um código curto (6 letras e números sem os que confundem: 0/O,
 * 1/I/L) e uma chave longa que só ela guarda. O dono digita o código no
 * celular; a TV pergunta de 3 em 3 segundos se já foi ligado e, com a chave,
 * recebe o link da barbearia.
 */
import { createHash, randomBytes, randomInt } from 'node:crypto'

export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const TAMANHO_CODIGO = 6
export const VALIDADE_CODIGO_MS = 10 * 60 * 1000

export function novoCodigoTv(): string {
  let s = ''
  for (let i = 0; i < TAMANHO_CODIGO; i++) s += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)]
  return s
}

export function novaChaveTv(): string {
  return randomBytes(24).toString('base64url')
}

export function hashChaveTv(chave: string): string {
  return createHash('sha256').update(chave).digest('hex')
}

/**
 * Deixa o código como a TV mostra: maiúsculo, sem espaço nem traço. Devolve
 * null se não for um código possível (o alfabeto não tem 0, O, 1, I nem L).
 */
export function normalizarCodigoTv(entrada: string): string | null {
  const c = String(entrada ?? '').toUpperCase().replace(/[\s.\-_]/g, '')
  if (c.length !== TAMANHO_CODIGO) return null
  for (const ch of c) if (!ALFABETO_CODIGO.includes(ch)) return null
  return c
}

export function chaveTvValida(chave: string): boolean {
  return /^[A-Za-z0-9_-]{30,40}$/.test(String(chave ?? ''))
}

export function codigoExpirado(criadoEm: string | Date, agora = Date.now()): boolean {
  const t = new Date(criadoEm).getTime()
  return !Number.isFinite(t) || agora - t > VALIDADE_CODIGO_MS
}
