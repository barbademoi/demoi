import { cache } from 'react'
import { BASE_CENTRAL, BASE_FIRE_V2, paraFireV2 } from './rotaV2'

export { BASE_CENTRAL, BASE_FIRE_V2 }

/**
 * Onde a Central está sendo mostrada nesta requisição.
 *
 * As mesmas telas da Demôi Fire abrem em dois lugares: no app laranja
 * (/admin/vendas) e dentro do BarberMeta 2.0 (/v2/fire). As páginas do 2.0
 * chamam usarBaseFire(BASE_FIRE_V2) antes de mostrar a tela da Central, e os
 * links internos usam rotaFire('/lista') para não jogar o admin para fora.
 *
 * cache() do React guarda um objeto por requisição no servidor, então uma
 * requisição não vaza para a outra. Só serve em componente de servidor.
 */
const guarda = cache((): { base: string } => ({ base: BASE_CENTRAL }))

export function usarBaseFire(base: string): void {
  guarda().base = base
}

export function baseFire(): string {
  return guarda().base
}

/** rotaFire('/custos') → '/admin/vendas/custos' ou '/v2/fire/custos'. */
export function rotaFire(sub = ''): string {
  return guarda().base + sub
}

/** A Visão geral com filtros: /admin/vendas no app laranja, /v2/fire/geral no 2.0 (lá /v2/fire é o painel). */
export function rotaVisaoGeral(): string {
  return guarda().base === BASE_CENTRAL ? BASE_CENTRAL : `${guarda().base}/geral`
}

/** Troca um link do admin pelo equivalente do 2.0 quando a tela está dentro dele. */
export function trocarBaseFire(href: string): string {
  if (guarda().base === BASE_CENTRAL) return href
  return paraFireV2(href) ?? href
}
