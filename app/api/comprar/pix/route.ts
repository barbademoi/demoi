import { createClient } from '@/lib/supabase/server'
import { contaParaCompra, pixDoPedido } from '@/lib/compra/pedido'
import { ehProdutoCompra, type DadosPedidoCompra } from '@/lib/compra/produtos'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** Pix de reserva com o valor do pedido (não grava nada). A unidade extra calcula pelos apps. */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { produto?: string; dados?: DadosPedidoCompra }
    if (!ehProdutoCompra(corpo.produto)) return Response.json({ ok: false, erro: 'Produto inválido.' })
    let conta = null
    if (corpo.produto === 'unidade') {
      const { data: { user } } = await createClient().auth.getUser()
      conta = await contaParaCompra(user)
    }
    return Response.json(await pixDoPedido(corpo.produto, corpo.dados ?? {}, conta))
  } catch {
    return Response.json({ ok: false, erro: 'Não deu certo. Tente de novo.' })
  }
}
