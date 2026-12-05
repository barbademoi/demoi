import { pixDaCompra } from '@/lib/compra/pedido'
import { ehProdutoCompra } from '@/lib/compra/produtos'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** Pix de reserva com o valor do produto (não grava nada). */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { produto?: string }
    if (!ehProdutoCompra(corpo.produto)) return Response.json({ ok: false, erro: 'Produto inválido.' })
    return Response.json(await pixDaCompra(corpo.produto))
  } catch {
    return Response.json({ ok: false, erro: 'Não deu certo. Tente de novo.' })
  }
}
