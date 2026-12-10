/**
 * BARBERMETA 2.0 · metal do visual premium.
 *
 * O dono escolhe o metal; vale para as telas dele, as dos barbeiros e o Modo
 * TV. As cores ficam no bm2.css ([data-b2-metal=…]); aqui só a lista, os
 * nomes e a amostra que aparece no seletor.
 */

export const METAIS = ['ouro', 'platina', 'rubi', 'cobre', 'rose', 'esmeralda', 'safira', 'violeta'] as const
export type Metal = (typeof METAIS)[number]

export const METAL_PADRAO: Metal = 'ouro'

export const NOMES_METAL: Record<Metal, string> = {
  ouro: 'Ouro',
  platina: 'Platina',
  rubi: 'Rubi',
  cobre: 'Cobre',
  rose: 'Rosé',
  esmeralda: 'Esmeralda',
  safira: 'Safira',
  violeta: 'Violeta',
}

/** Brilho, meio e sombra de cada metal (a amostra redonda do seletor). */
export const AMOSTRA_METAL: Record<Metal, [string, string, string]> = {
  ouro: ['#FFEDB0', '#E3B04B', '#8F621B'],
  platina: ['#FFFFFF', '#BCC6D4', '#5C6879'],
  rubi: ['#FFB8C0', '#D42A42', '#6E0D1C'],
  cobre: ['#FFD6B3', '#DE7D33', '#7C3812'],
  rose: ['#FFE0D8', '#D99A8E', '#7C463C'],
  esmeralda: ['#A8EBC9', '#23A066', '#0B4429'],
  safira: ['#BCD0F8', '#3A6BC8', '#142C66'],
  violeta: ['#E2DCFF', '#8E7DFF', '#4535C2'],
}

export function metalValido(v: unknown): Metal {
  return typeof v === 'string' && (METAIS as readonly string[]).includes(v) ? (v as Metal) : METAL_PADRAO
}

/** Fundo da amostra: metal polido (brilho em cima, sombra embaixo). */
export function gradienteAmostra(m: Metal): string {
  const [a, b, c] = AMOSTRA_METAL[m]
  return `linear-gradient(160deg, ${a} 0%, ${b} 48%, ${c} 56%, ${b} 100%)`
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** Metal escolhido pela barbearia. Sem linha, sem coluna ou erro: ouro. */
export async function metalDaBarbearia(db: Db, barbeariaId: string | null | undefined): Promise<Metal> {
  if (!barbeariaId) return METAL_PADRAO
  try {
    const { data } = await db.from('bm2_barbearias').select('metal').eq('barbearia_id', barbeariaId).maybeSingle()
    return metalValido(data?.metal)
  } catch {
    return METAL_PADRAO
  }
}
