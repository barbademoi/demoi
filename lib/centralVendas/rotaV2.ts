/**
 * Endereços da Demôi Fire dentro do BarberMeta 2.0 (sem nada de servidor:
 * serve para os links do servidor e para o clique no navegador).
 *
 *   /admin/vendas            → /v2/fire              (o painel)
 *   /admin/vendas/<aba>      → /v2/fire/<aba>
 *   /admin/<tela antiga>     → /v2/fire/ferramentas/<tela antiga>
 */
export const BASE_CENTRAL = '/admin/vendas'
export const BASE_FIRE_V2 = '/v2/fire'

/** Telas antigas do admin (aba Ferramentas) que também abrem dentro do 2.0. */
export const TELAS_ANTIGAS = [
  'cortesias', 'tarefix', 'brindoleta', 'assinaturas', 'unidades', 'contas',
  'saude-clientes', 'uso', 'crescimento', 'whatsapps', 'chat', 'treinamentos',
] as const
export type TelaAntiga = (typeof TELAS_ANTIGAS)[number]

export function ehTelaAntiga(v: string): v is TelaAntiga {
  return (TELAS_ANTIGAS as readonly string[]).includes(v)
}

/** O endereço equivalente no 2.0, ou null quando o link não é da Central. */
export function paraFireV2(href: string): string | null {
  if (href === BASE_CENTRAL || href.startsWith(`${BASE_CENTRAL}/`) || href.startsWith(`${BASE_CENTRAL}?`)) {
    return BASE_FIRE_V2 + href.slice(BASE_CENTRAL.length)
  }
  const m = /^\/admin\/([a-z-]+)([?#].*)?$/.exec(href)
  if (m && ehTelaAntiga(m[1])) return `${BASE_FIRE_V2}/ferramentas/${m[1]}${m[2] ?? ''}`
  // "Voltar" das telas antigas que levam ao painel do 1.0
  if (href === '/dashboard/brindoleta' || href === '/dashboard/tarefix') return `${BASE_FIRE_V2}/ferramentas`
  return null
}
