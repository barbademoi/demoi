import html from '@/public/extra/calculadora-extrafix.html'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'

/**
 * barbermeta.com.br/extra · Calculadora do Extrafix.
 * Serve o calculadora-extrafix.html (public/extra, o arquivo publicado como
 * veio). O vídeo e a capa ficam na mesma pasta: aqui só apontamos o caminho
 * deles para /extra/, porque a página abre em /extra (sem a barra no fim).
 * O ?o= (origem) fica na barra de endereço e a própria página lê.
 * ?agora=2026-12-06T10:01 simula a data, só fora da produção ou pro admin logado.
 */
export const dynamic = 'force-dynamic'

const PAGINA = html.replace(/(src|poster)="extrafix-celular\./g, '$1="/extra/extrafix-celular.')

export async function GET(req: Request) {
  const param = new URL(req.url).searchParams.get('agora')
  let corpo = PAGINA
  let cache = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
  if (param) {
    cache = 'private, no-store'
    const { agora, simulado } = await agoraDoLancamento(param)
    if (simulado) corpo = corpo.replace('<script>', `<script>window.XF_AGORA=${JSON.stringify(agora.toISOString())}</script>\n<script>`)
  }
  return new Response(corpo, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache } })
}
