import { origemPublica } from '@/lib/tarefix/extrafixCheckout'
import { confirmarPagamentoCompra } from '@/lib/compra/pedido'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/**
 * Webhook da InfinitePay (Tarefix, BarberMeta e Plus). O aviso não é
 * assinado: o pagamento só vale depois de conferido na InfinitePay
 * (payment_check). Conferido, a compra é liberada sozinha.
 * 200 = recebido · 400 = não reconheci/não está pago · 503 = tente de novo.
 */
export async function POST(req: Request) {
  let b: Record<string, unknown>
  try {
    b = (await req.json()) as Record<string, unknown>
  } catch {
    return Response.json({ ok: false }, { status: 400 })
  }
  const txt = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '')
  const r = await confirmarPagamentoCompra(
    {
      orderNsu: txt(b?.order_nsu),
      transactionNsu: txt(b?.transaction_nsu),
      slug: txt(b?.invoice_slug ?? b?.slug),
      comprovante: txt(b?.receipt_url) || null,
    },
    fetch,
    new Date(),
    origemPublica(req.headers.get('x-forwarded-host') ?? req.headers.get('host'))
  )
  if (r.estado === 'pago') return Response.json({ ok: true })
  if (r.estado === 'erro') return Response.json({ ok: false }, { status: 503 })
  return Response.json({ ok: false, estado: r.estado }, { status: 400 })
}
