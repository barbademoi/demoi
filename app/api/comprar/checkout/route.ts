import { createClient } from '@/lib/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { origemPublica } from '@/lib/tarefix/extrafixCheckout'
import { abrirCheckoutCompra, contaParaCompra } from '@/lib/compra/pedido'
import { ehProdutoCompra, type DadosPedidoCompra } from '@/lib/compra/produtos'
import { enviarEventoDaVenda, rastreioDaRequisicao } from '@/lib/meta/capi'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/**
 * "Ir para o pagamento" (Tarefix, BarberMeta e Plus): grava o pedido e
 * devolve o link do checkout da InfinitePay. Com alguém logado, o acesso vai
 * para essa conta. Sem checkout, responde semCheckout e a página usa o Pix.
 */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { produto?: string; dados?: DadosPedidoCompra }
    if (!ehProdutoCompra(corpo.produto)) return Response.json({ ok: false, erro: 'Produto inválido.' })
    const { data: { user } } = await createClient().auth.getUser()
    const conta = await contaParaCompra(user)
    const r = await abrirCheckoutCompra(
      corpo.produto,
      corpo.dados ?? {},
      conta,
      origemPublica(req.headers.get('x-forwarded-host') ?? req.headers.get('host')),
      async () => dentroDoLimite(createTarefixAdmin())
    )
    // Pixel da Meta: InitiateCheckout pelo servidor (e guarda o rastreio para o Purchase)
    if (r.ok && r.id) await enviarEventoDaVenda(r.id, 'InitiateCheckout', rastreioDaRequisicao(req))
    return Response.json(r)
  } catch (e) {
    console.error('[api/comprar/checkout]', e)
    return Response.json({ ok: false, semCheckout: true })
  }
}
