import html from '@/conteudo/extrafix/pagina-venda.html'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { montarPaginaVenda } from '@/lib/tarefix/paginaVenda'

/**
 * barbermeta.com.br/extrafix/comprar · página de venda do Extrafix.
 * Serve o index.html da pasta pagina-extrafix (conteudo/extrafix), com as
 * constantes ligadas à config do lançamento e o formulário ligado à compra.
 */
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

export async function GET() {
  const cfg = await lerConfigExtrafix()
  const { html: pagina, faltou } = montarPaginaVenda(html, cfg.linkCartao)
  if (faltou.length) console.error('[extrafix/comprar] trechos não encontrados no HTML:', faltou.join(', '))
  return new Response(pagina, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } })
}
