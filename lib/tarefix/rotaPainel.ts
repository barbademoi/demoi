import { cache } from 'react'
import { painelParaV2 } from './rotaV2'

/**
 * Onde a tela do painel está sendo mostrada nesta requisição: no painel de
 * sempre (/tarefix/painel) ou dentro do BarberMeta 2.0. As páginas do 2.0
 * chamam usarPainelV2() antes de montar a tela; os redirects das telas usam
 * rotaPainel() e caem no lugar certo.
 */
const guarda = cache((): { v2: boolean } => ({ v2: false }))

export function usarPainelV2() {
  guarda().v2 = true
}

export const painelNoV2 = () => guarda().v2

/** /tarefix/painel/... → o mesmo lugar no 2.0, quando a tela está no 2.0. */
export function rotaPainel(href: string): string {
  if (!guarda().v2) return href
  return painelParaV2(href) ?? href
}
