/**
 * TAREFIX e EXTRAFIX dentro do BarberMeta 2.0.
 *
 * As telas são as mesmas do painel do Tarefix (/tarefix/painel/...). No 2.0
 * elas moram em dois endereços:
 *   /v2/tarefix/...  → /tarefix/painel/...            (tarefas da equipe)
 *   /v2/extrafix/... → /tarefix/painel/vendas/...      (vendas)
 *   /v2/extrafix/planos → /tarefix/painel/plano-vendas
 *
 * Funções puras (servidor e navegador): os links fixos das telas, feitos para o
 * painel de sempre, viram o endereço do 2.0 quando a tela está aberta lá.
 */

export const PAINEL_TF = '/tarefix/painel'
export const BASE_TF_V2 = '/v2/tarefix'
export const BASE_XF_V2 = '/v2/extrafix'

function separar(href: string): [string, string] {
  const i = href.search(/[?#]/)
  return i < 0 ? [href, ''] : [href.slice(0, i), href.slice(i)]
}

const dentro = (caminho: string, base: string) => caminho === base || caminho.startsWith(`${base}/`)

/** /tarefix/painel… → o mesmo lugar no 2.0 (null se não for do painel). */
export function painelParaV2(href: string): string | null {
  const [cam, resto] = separar(String(href ?? ''))
  if (!dentro(cam, PAINEL_TF)) return null
  const sub = cam.slice(PAINEL_TF.length) // '' ou '/x/y'
  if (dentro(sub, '/vendas')) return BASE_XF_V2 + sub.slice('/vendas'.length) + resto
  if (dentro(sub, '/plano-vendas')) return `${BASE_XF_V2}/planos${sub.slice('/plano-vendas'.length)}${resto}`
  // Mentorados e acessos ficam na Demôi Fire do 2.0
  if (sub === '/acessos') return `/v2/fire/acessos${resto}`
  return BASE_TF_V2 + sub + resto
}

/** O inverso: /v2/tarefix… ou /v2/extrafix… → /tarefix/painel… (null se não for). */
export function v2ParaPainel(href: string): string | null {
  const [cam, resto] = separar(String(href ?? ''))
  if (dentro(cam, BASE_TF_V2)) return PAINEL_TF + cam.slice(BASE_TF_V2.length) + resto
  if (dentro(cam, BASE_XF_V2)) {
    const sub = cam.slice(BASE_XF_V2.length)
    if (dentro(sub, '/planos')) return `${PAINEL_TF}/plano-vendas${sub.slice('/planos'.length)}${resto}`
    return `${PAINEL_TF}/vendas${sub}${resto}`
  }
  return null
}

/** A tela aberta é do Tarefix/Extrafix no 2.0? */
export const ehPainelV2 = (pathname: string | null | undefined) => {
  const p = String(pathname ?? '')
  return dentro(p, BASE_TF_V2) || dentro(p, BASE_XF_V2)
}

/**
 * Para botões das telas (router.push, location): no 2.0 vai para o endereço
 * do 2.0; no painel de sempre fica como está.
 */
export function noPainelAtual(href: string): string {
  if (typeof window === 'undefined' || !ehPainelV2(window.location.pathname)) return href
  return painelParaV2(href) ?? href
}
