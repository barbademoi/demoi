import QRCode from 'qrcode'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { ABERTURA, quandoTexto, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra, validarCompra, type DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { pixCopiaECola } from '@/lib/tarefixModulo/pixCopiaECola'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** "Gerar o Pix": confere o formulário e devolve o Pix com o preço da hora (não grava nada). */
export async function POST(req: Request) {
  try {
    const corpo = (await req.json()) as { dados?: DadosCompra; agora?: string }
    const v = validarCompra(corpo.dados ?? ({} as DadosCompra))
    if (!v.ok) return Response.json(v)
    const { agora } = await agoraDoLancamento(corpo.agora)
    const valor = precoDaCompra(agora)
    if (valor === null) return Response.json({ ok: false, erro: `As vendas abrem ${quandoTexto(ABERTURA)}.` })
    const cfg = await lerConfigExtrafix()
    let copiaECola: string | null = null
    let qr: string | null = null
    if (cfg.pix.chave) {
      copiaECola = pixCopiaECola({ chave: cfg.pix.chave, nome: cfg.pix.nome || 'EXTRAFIX', cidade: cfg.pix.cidade, valorCentavos: valor, txid: 'EXTRAFIX' })
      qr = await QRCode.toDataURL(copiaECola, { margin: 1, width: 420, errorCorrectionLevel: 'M' })
    }
    return Response.json({ ok: true, valor, rotulo: reaisDeCentavos(valor), rotuloCentavos: `R$ ${(valor / 100).toFixed(2).replace('.', ',')}`, copiaECola, qr, recebedor: cfg.pix.nome })
  } catch {
    return Response.json({ ok: false, erro: 'Não deu certo. Tente de novo.' })
  }
}
