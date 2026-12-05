import { createClient } from '@/lib/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { contaParaCompra, registrarPixCompra } from '@/lib/compra/pedido'
import { ehProdutoCompra, type DadosPedidoCompra } from '@/lib/compra/produtos'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** "Já fiz o Pix" (Pix de reserva): o pedido fica pendente e o admin libera no painel. */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { produto?: string; dados?: DadosPedidoCompra }
    if (!ehProdutoCompra(corpo.produto)) return Response.json({ ok: false, erro: 'Produto inválido.' })
    const { data: { user } } = await createClient().auth.getUser()
    const conta = await contaParaCompra(user)
    return Response.json(await registrarPixCompra(corpo.produto, corpo.dados ?? {}, conta, async () => dentroDoLimite(createTarefixAdmin())))
  } catch {
    return Response.json({ ok: false, erro: 'Não deu certo. Tente de novo.' })
  }
}
