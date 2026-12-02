import { versaoPublicada } from '@/lib/tarefix/versao'

/**
 * Versão no ar. A tela do barbeiro compara com a versão em que foi aberta:
 * se mudou (houve deploy com o app aberto), recarrega sozinha, para os botões
 * ("+1 vendi", "feito") não falharem em silêncio.
 */
export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json({ v: versaoPublicada() }, { headers: { 'Cache-Control': 'no-store' } })
}
