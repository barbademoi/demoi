import html from '@/public/extra/calculadora-extrafix.html'
import { montarCalculadora } from '@/lib/tarefix/paginaVenda'

/**
 * barbermeta.com.br/extra · Calculadora do Extrafix.
 * Serve o calculadora-extrafix.html (public/extra) com as datas, o grupo e o
 * link da página de venda ligados à config do lançamento, a medição ligada e
 * o ?agora= para simular a hora. O ?o= (origem) fica na barra de endereço.
 */
export const dynamic = 'force-dynamic'

export async function GET() {
  const { html: pagina, faltou } = montarCalculadora(html, {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    chave: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  })
  if (faltou.length) console.error('[extra] trechos não encontrados no HTML:', faltou.join(', '))
  return new Response(pagina, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' } })
}
