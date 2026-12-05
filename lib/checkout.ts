/**
 * LINKS E PREÇOS DE COMPRA.
 *
 * O ACESSO ANUAL é a oferta pública atual: pagamento ÚNICO de R$ 97 por 1 ano
 * com tudo incluso. É vendido no checkout próprio (/comprar: InfinitePay, Pix
 * ou cartão, conta liberada sozinha; ver lib/compra). Antes saía da Hotmart;
 * os links de lá não são mais divulgados.
 *
 * A ASSINATURA RECORRENTE saiu da página pública, mas os links continuam aqui:
 * quem já assina segue sendo cobrado e atendido normalmente, e apagar as
 * constantes só esconderia de nós o que ainda está no ar.
 */
export const CHECKOUT_ANUAL_UNICO_URL = '/comprar'
/** Plus (Financeiro + Feedback Premiado), R$ 29 uma vez, na conta logada. */
export const CHECKOUT_PLUS_URL = '/comprar/plus'
export const PRECO_ANUAL_UNICO = 97
export const DIAS_ANUAL_UNICO = 365

// ── Assinatura recorrente — fora da página pública, viva por trás ──────────
export const CHECKOUT_MENSAL_URL = 'https://pay.hotmart.com/L107067258I?off=vmgc66i0'
export const CHECKOUT_ANUAL_URL = 'https://pay.hotmart.com/L107067258I?off=01rp1xhx'

export const PRECO_MENSAL = 34.9
export const PRECO_ANUAL = 297
export const EQUIVALENTE_MENSAL_ANUAL = PRECO_ANUAL / 12
export const ECONOMIA_ANUAL = PRECO_MENSAL * 12 - PRECO_ANUAL
