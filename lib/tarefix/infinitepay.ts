/**
 * InfinitePay · Checkout Integrado (link de pagamento Pix + cartão por pedido).
 * - POST /links cria o link com o valor da hora e os dados do comprador;
 * - depois de pagar, a InfinitePay chama o webhook e devolve o comprador ao
 *   site, mas nenhum dos dois é assinado: o pagamento só vale depois de
 *   conferido no POST /payment_check.
 * Não precisa de chave de API: basta a InfiniteTag (handle) com o "checkout
 * integrado" ligado no app da InfinitePay. Só o servidor usa este módulo.
 */

export const API_INFINITEPAY = 'https://api.checkout.infinitepay.io'

type Buscar = (url: string, init: RequestInit) => Promise<Response>

/** InfiniteTag sem o $ e sem espaços (letras, números, ponto, _ e -). */
export function limparTag(v: string | null | undefined): string {
  const t = (v ?? '').trim().replace(/^\$/, '').toLowerCase()
  return /^[a-z0-9][a-z0-9._-]{1,59}$/.test(t) ? t : ''
}

/** WhatsApp → +55DDDNÚMERO (vazio se não der). */
export function telefoneInfinitePay(whatsapp: string): string {
  const d = (whatsapp ?? '').replace(/\D/g, '')
  if (d.length === 10 || d.length === 11) return `+55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return `+${d}`
  return ''
}

/** A URL do checkout na resposta do /links (o nome do campo não é documentado). */
export function acharUrlCheckout(r: unknown): string | null {
  const ehUrl = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/\S+$/.test(v)
  if (!r || typeof r !== 'object') return ehUrl(r) ? r : null
  const o = r as Record<string, unknown>
  for (const k of ['url', 'link', 'checkout_url', 'payment_url', 'invoice_url', 'short_url']) if (ehUrl(o[k])) return o[k] as string
  for (const k of ['data', 'link', 'result', 'checkout']) {
    if (o[k] && typeof o[k] === 'object') {
      const u = acharUrlCheckout(o[k])
      if (u) return u
    }
  }
  // último recurso: qualquer https da InfinitePay em qualquer campo
  const todas: string[] = []
  const varrer = (v: unknown, fundo: number) => {
    if (fundo > 4) return
    if (ehUrl(v)) todas.push(v)
    else if (v && typeof v === 'object') Object.values(v as object).forEach((x) => varrer(x, fundo + 1))
  }
  varrer(r, 0)
  return todas.find((u) => /infinitepay|invoice|checkout/i.test(u) && !/webhook|obrigado/i.test(u)) ?? null
}

export type PedidoLink = {
  handle: string
  orderNsu: string
  valorCentavos: number
  descricao: string
  cliente?: { nome: string; email: string; whatsapp: string }
  redirectUrl: string
  webhookUrl: string
}

/** Corpo do POST /links. */
export function corpoLink(p: PedidoLink, comCliente = true): Record<string, unknown> {
  const corpo: Record<string, unknown> = {
    handle: p.handle,
    items: [{ quantity: 1, price: p.valorCentavos, description: p.descricao }],
    order_nsu: p.orderNsu,
    redirect_url: p.redirectUrl,
    webhook_url: p.webhookUrl,
  }
  if (comCliente && p.cliente) {
    const cliente: Record<string, string> = { name: p.cliente.nome, email: p.cliente.email }
    const tel = telefoneInfinitePay(p.cliente.whatsapp)
    if (tel) cliente.phone_number = tel
    corpo.customer = cliente
  }
  return corpo
}

async function postar(buscar: Buscar, caminho: string, corpo: unknown, ms = 10_000): Promise<{ status: number; json: unknown }> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await buscar(`${API_INFINITEPAY}${caminho}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(corpo),
      signal: ctl.signal,
      cache: 'no-store',
    })
    let json: unknown = null
    try {
      json = await r.json()
    } catch {
      json = null
    }
    return { status: r.status, json }
  } finally {
    clearTimeout(t)
  }
}

/** Mensagem de erro da InfinitePay em português simples (para o admin). */
export function erroInfinitePay(status: number, json: unknown): string {
  const o = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  if (o.error === 'external_checkout_not_enabled') return 'O checkout integrado está desligado na InfinitePay (ou a InfiniteTag está errada). Ligue em Configurações do Checkout → Habilitar checkout integrado.'
  const msg = typeof o.message === 'string' ? o.message : typeof o.error === 'string' ? o.error : ''
  return `InfinitePay respondeu ${status}${msg ? `: ${msg.slice(0, 200)}` : ''}`
}

/**
 * Cria o link de pagamento. Se a InfinitePay recusar os dados do comprador,
 * tenta de novo sem eles (o comprador digita no checkout).
 */
export async function criarLinkInfinitePay(p: PedidoLink, buscar: Buscar = fetch): Promise<{ ok: true; url: string } | { ok: false; erro: string; status: number }> {
  try {
    let r = await postar(buscar, '/links', corpoLink(p, true))
    if (r.status >= 400 && r.status < 500 && r.status !== 404 && p.cliente) r = await postar(buscar, '/links', corpoLink(p, false))
    const url = r.status < 300 ? acharUrlCheckout(r.json) : null
    if (url) return { ok: true, url }
    if (r.status < 300) return { ok: false, erro: 'A InfinitePay não devolveu o link do checkout.', status: r.status }
    return { ok: false, erro: erroInfinitePay(r.status, r.json), status: r.status }
  } catch (e) {
    return { ok: false, erro: (e as Error)?.name === 'AbortError' ? 'A InfinitePay demorou para responder.' : 'Não consegui falar com a InfinitePay.', status: 0 }
  }
}

export type Conferencia = { pago: boolean; valorCentavos: number | null; pagoCentavos: number | null; parcelas: number | null; metodo: string | null }

/**
 * Confere o pagamento na InfinitePay. `null` = não deu pra conferir agora
 * (rede/erro deles: vale tentar de novo); `pago: false` = não está pago.
 */
export async function conferirPagamentoInfinitePay(
  c: { handle: string; orderNsu: string; transactionNsu: string; slug: string },
  buscar: Buscar = fetch
): Promise<Conferencia | null> {
  try {
    const r = await postar(buscar, '/payment_check', { handle: c.handle, order_nsu: c.orderNsu, transaction_nsu: c.transactionNsu, slug: c.slug }, 8_000)
    if (r.status >= 500 || r.status === 0 || r.status === 429) return null
    const o = (r.json && typeof r.json === 'object' ? r.json : {}) as Record<string, unknown>
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)
    const pago = r.status < 300 && o.success === true && o.paid === true
    return { pago, valorCentavos: num(o.amount), pagoCentavos: num(o.paid_amount), parcelas: num(o.installments), metodo: typeof o.capture_method === 'string' ? o.capture_method.slice(0, 30) : null }
  } catch {
    return null
  }
}

/** "pix" → Pix · "credit_card" → Cartão (3x). */
export function rotuloMetodo(metodo: string | null | undefined, parcelas?: number | null): string {
  if (!metodo) return 'InfinitePay'
  if (metodo === 'pix') return 'Pix'
  if (/card|cartao|credit/i.test(metodo)) return parcelas && parcelas > 1 ? `Cartão ${parcelas}x` : 'Cartão'
  return metodo
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
