import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { origemPublica } from '@/lib/tarefix/extrafixCheckout'
import { abrirCheckoutAvulso, type DadosAvulso } from '@/lib/compra/avulso'
import { enviarEventoDaVenda, rastreioDaRequisicao } from '@/lib/meta/capi'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** "Ir para o pagamento" de um produto avulso: grava o pedido e devolve o link da InfinitePay. */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { slug?: string; dados?: DadosAvulso }
    const r = await abrirCheckoutAvulso(
      String(corpo.slug ?? ''),
      corpo.dados ?? {},
      origemPublica(req.headers.get('x-forwarded-host') ?? req.headers.get('host')),
      async () => dentroDoLimite(createTarefixAdmin()),
    )
    // Pixel da Meta: InitiateCheckout pelo servidor (e guarda o rastreio para o Purchase)
    if (r.ok && r.id) await enviarEventoDaVenda(r.id, 'InitiateCheckout', rastreioDaRequisicao(req))
    return Response.json(r)
  } catch (e) {
    console.error('[api/comprar/avulso/checkout]', e)
    return Response.json({ ok: false, erro: 'Não deu certo agora. Tente de novo em instantes.' })
  }
}
