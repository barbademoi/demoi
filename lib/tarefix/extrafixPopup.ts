/**
 * Popup do lançamento do Extrafix no dashboard do BarberMeta (regras puras).
 * No máximo 1 vez por dia e 3 no total; para de vez depois do primeiro clique;
 * some depois do fechamento (segunda, 07/12, 23h59).
 */
export const FIM_DO_POPUP_EXTRAFIX = new Date('2026-12-08T00:00:00-03:00').getTime()
const MAXIMO = 3

export type EstadoPopup = { vezes: number; dia: string; clicou: boolean }

export function podeMostrarPopupExtrafix(e: EstadoPopup, hoje: string, agora: number): boolean {
  if (agora >= FIM_DO_POPUP_EXTRAFIX) return false
  return !e.clicou && e.vezes < MAXIMO && e.dia !== hoje
}

/** O popup do Extrafix ainda vale? (o do Tarefix espera até lá) */
export function lancamentoExtrafixNoAr(agora: number = Date.now()): boolean {
  return agora < FIM_DO_POPUP_EXTRAFIX
}
