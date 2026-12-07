import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'
import { abrirCheckoutExtrafix, origemPublica } from '@/lib/tarefix/extrafixCheckout'
import type { DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { enviarEventoDaVenda, rastreioDaRequisicao } from '@/lib/meta/capi'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/**
 * "Ir pro pagamento": grava o pedido (pendente) e devolve o link do checkout
 * da InfinitePay com o preço da hora. Sem InfiniteTag (ou com a InfinitePay
 * fora do ar), responde semCheckout e a página usa o Pix.
 */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { dados?: DadosCompra; agora?: string }
    const { agora, simulado } = await agoraDoLancamento(corpo.agora)
    const r = await abrirCheckoutExtrafix(
      corpo.dados ?? ({} as DadosCompra),
      { agora, simulado: Boolean(simulado) },
      origemPublica(req.headers.get('x-forwarded-host') ?? req.headers.get('host')),
      async () => (simulado ? true : dentroDoLimite(createTarefixAdmin()))
    )
    // Pixel da Meta: InitiateCheckout pelo servidor (e guarda o rastreio para o Purchase)
    if (r.ok && r.id) await enviarEventoDaVenda(r.id, 'InitiateCheckout', rastreioDaRequisicao(req))
    return Response.json(r)
  } catch {
    return Response.json({ ok: false, semCheckout: true })
  }
}
