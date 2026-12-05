import html from '@/conteudo/extrafix/pagina-venda.html'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { montarPaginaVenda } from '@/lib/tarefix/paginaVenda'
import { createClient } from '@/lib/supabase/server'

/**
 * barbermeta.com.br/extrafix/comprar · página de venda do Extrafix.
 * Serve o index.html da pasta pagina-extrafix (conteudo/extrafix), com as
 * constantes ligadas à config do lançamento e o formulário ligado à compra.
 */
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

/** Quem já está logado em algum app (mesmo login) compra com o mesmo e-mail. */
async function emailLogado(): Promise<string> {
  try {
    const {
      data: { user },
    } = await createClient().auth.getUser()
    return user?.email ?? ''
  } catch {
    return ''
  }
}

export async function GET() {
  const [cfg, email] = await Promise.all([lerConfigExtrafix(), emailLogado()])
  const { html: pagina, faltou } = montarPaginaVenda(html, cfg.linkCartao, email)
  if (faltou.length) console.error('[extrafix/comprar] trechos não encontrados no HTML:', faltou.join(', '))
  return new Response(pagina, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } })
}
