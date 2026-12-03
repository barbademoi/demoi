import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'
import { registrarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import type { DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/**
 * "Já paguei" (Pix) ou "Pagar no cartão": grava a compra como pendente e
 * avisa o admin no celular. O preço sai do relógio do servidor (o ?agora=
 * de teste só vale pro admin ou fora da produção).
 */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { dados?: DadosCompra; agora?: string; precoVisto?: number | null }
    const { agora, simulado } = await agoraDoLancamento(corpo.agora)
    const r = await registrarCompraExtrafix(
      corpo.dados ?? ({} as DadosCompra),
      { agora, simulado: Boolean(simulado), precoVisto: typeof corpo.precoVisto === 'number' ? corpo.precoVisto : null },
      async () => (simulado ? true : dentroDoLimite(createTarefixAdmin()))
    )
    return Response.json(r)
  } catch {
    return Response.json({ ok: false, erro: 'Não deu certo. Tente de novo.' })
  }
}
