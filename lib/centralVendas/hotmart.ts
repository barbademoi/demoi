/**
 * CENTRAL DE VENDAS · o que chega pelo webhook da Hotmart vira venda.
 *
 * As vendas antigas vieram da planilha da Hotmart (importada uma vez). Daqui
 * pra frente, cada cobrança aprovada (a assinatura mensal continua cobrando
 * por lá) entra sozinha em tarefix.vendas_externas, com a transação como
 * chave: a Hotmart repete o mesmo evento várias vezes e a venda entra uma só.
 *
 * Regras puras aqui; quem grava é lib/centralVendas/dados.ts.
 */

import type { StatusVenda } from './regras'

/** Nomes dos produtos da Hotmart, iguais aos da planilha importada. */
export const PRODUTOS_HOTMART: Record<string, string> = {
  '7737399': 'BarberMeta',
  '8272423': 'BarberMeta Assinatura',
  '7930790': 'Controle Financeiro (adicional)',
}

const EVENTO_STATUS: Record<string, StatusVenda> = {
  PURCHASE_APPROVED: 'pago',
  PURCHASE_COMPLETE: 'pago',
  PURCHASE_REFUNDED: 'reembolsado',
  PURCHASE_CHARGEBACK: 'reembolsado',
  PURCHASE_PROTEST: 'reembolsado',
  PURCHASE_CANCELED: 'cancelado',
  PURCHASE_EXPIRED: 'cancelado',
}

const FORMA: Record<string, string> = {
  PIX: 'Pix',
  PIX_AUTOMATIC: 'PIX Automático',
  CREDIT_CARD: 'Cartão de Crédito',
  BILLET: 'Boleto',
  APPLE_PAY: 'Apple Pay',
  GOOGLE_PAY: 'Google Pay',
  PAYPAL: 'PayPal',
}

function ler(campos: Record<string, unknown>, caminhos: string[]): string | null {
  for (const c of caminhos) {
    const v = c.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), campos)
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return null
}

function centavos(v: string | null): number | null {
  if (v === null) return null
  const n = Number(v.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

export interface VendaHotmart {
  transacao: string
  status: StatusVenda
  produto: string
  cliente: string
  email: string | null
  whatsapp: string | null
  valor_centavos: number
  liquido_centavos: number | null
  forma: string | null
  data: string
  observacao: string | null
  /** o código do link curto (aba Links), quando o pagamento veio de um */
  link: string | null
}

/** src/sck do link de pagamento: o código do link curto, se tiver o formato. */
function linkDoEvento(campos: Record<string, unknown>): string | null {
  for (const c of ['data.purchase.origin.src', 'data.purchase.origin.sck', 'data.purchase.sckPaymentLink', 'data.purchase.origin.xcod', 'src', 'sck', 'xcod']) {
    const v = (ler(campos, [c]) ?? '').trim().toLowerCase()
    if (/^[a-z0-9][a-z0-9-]{1,39}$/.test(v)) return v
  }
  return null
}

/**
 * O evento vira venda? null = não é venda (acesso à área de membros, boleto
 * impresso, troca de plano) ou é o teste da própria Hotmart.
 */
export function vendaDoEventoHotmart(evento: string, campos: Record<string, unknown>, agora: Date = new Date()): VendaHotmart | null {
  const status = EVENTO_STATUS[evento]
  if (!status) return null
  const transacao = ler(campos, ['data.purchase.transaction', 'transaction', 'trk'])
  if (!transacao) return null
  const productId = ler(campos, ['data.product.id', 'prod', 'product_id'])
  const nomeHotmart = ler(campos, ['data.product.name', 'prod_name', 'product_name'])
  // "Produto test postback" e afins: o botão de teste da Hotmart
  if (!productId || /^0+$/.test(productId) || /test/i.test(nomeHotmart ?? '')) return null
  const produto = PRODUTOS_HOTMART[productId] ?? (nomeHotmart ? nomeHotmart.replace(/\.+$/, '').slice(0, 120) : `Hotmart ${productId}`)

  const valor = centavos(ler(campos, ['data.purchase.price.value', 'data.purchase.full_price.value', 'price', 'purchase_price', 'full_price'])) ?? 0
  let liquido: number | null = null
  const comissoes = (campos as { data?: { commissions?: unknown } }).data?.commissions
  if (Array.isArray(comissoes)) {
    const minha = comissoes.find((c) => c && typeof c === 'object' && (c as Record<string, unknown>).source === 'PRODUCER') as Record<string, unknown> | undefined
    if (minha) liquido = centavos(String(minha.value ?? ''))
  }

  const tipo = ler(campos, ['data.purchase.payment.type', 'payment_type'])
  const parcelas = Number(ler(campos, ['data.purchase.payment.installments_number', 'installments_number']) ?? '1')
  let forma = tipo ? (FORMA[tipo.toUpperCase()] ?? tipo) : null
  if (forma === 'Cartão de Crédito' && parcelas > 1) forma = `${forma} ${parcelas}x`

  const aprovada = Number(ler(campos, ['data.purchase.approved_date', 'data.purchase.order_date']))
  const data = Number.isFinite(aprovada) && aprovada > 1_500_000_000_000 ? new Date(aprovada).toISOString() : agora.toISOString()

  const recorrencia = Number(ler(campos, ['data.purchase.recurrence_number', 'recurrence_number']))
  const zap = (ler(campos, ['data.buyer.checkout_phone', 'phone_checkout_number']) ?? '').replace(/\D/g, '')
  return {
    transacao: transacao.slice(0, 100),
    status,
    produto,
    cliente: (ler(campos, ['data.buyer.name', 'name']) ?? '').slice(0, 120),
    email: (ler(campos, ['data.buyer.email', 'email']) ?? '').toLowerCase().slice(0, 160) || null,
    whatsapp: zap.length >= 10 ? zap.slice(0, 15) : null,
    valor_centavos: valor,
    liquido_centavos: liquido,
    forma,
    data,
    observacao: Number.isFinite(recorrencia) && recorrencia > 0 ? `${recorrencia}ª cobrança da assinatura` : null,
    link: linkDoEvento(campos),
  }
}
