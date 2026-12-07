import { NextResponse } from 'next/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import {
  COOKIE_LINK, COOKIE_VISITANTE, DIAS_COOKIE_LINK, codigoValido, dispositivo, ehRobo, montarDestino,
} from '@/lib/centralVendas/links'

/**
 * barbermeta.com.br/l/<codigo> · link curto do Demôi Fire (aba Links).
 * Conta o clique (a prévia do WhatsApp e do Instagram não conta), guarda o
 * código num cookie por 30 dias (a venda do checkout próprio leva o código) e
 * manda para o destino. Link que não existe vai para a página inicial.
 */
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

const VISITANTE_RE = /^[a-zA-Z0-9-]{8,64}$/

function lerCookie(req: Request, nome: string): string | null {
  const todos = req.headers.get('cookie') ?? ''
  for (const parte of todos.split(';')) {
    const [k, ...v] = parte.trim().split('=')
    if (k === nome) return decodeURIComponent(v.join('='))
  }
  return null
}

export async function GET(req: Request, { params }: { params: { codigo: string } }) {
  const base = new URL(req.url).origin
  const codigo = codigoValido(params.codigo)
  const semCache = { 'Cache-Control': 'no-store' }
  if (!codigo) return NextResponse.redirect(`${base}/`, { status: 302, headers: semCache })

  const db = createTarefixAdmin()
  const { data: link, error } = await db.from('links').select('id, destino').eq('codigo', codigo).maybeSingle()
  if (error) console.error('[l] ler link:', error.message)
  if (!link) return NextResponse.redirect(`${base}/`, { status: 302, headers: semCache })

  const res = NextResponse.redirect(montarDestino(link.destino as string, codigo, base), { status: 302, headers: semCache })
  const ua = req.headers.get('user-agent')
  if (ehRobo(ua)) return res

  const seguro = base.startsWith('https:')
  let visitante = lerCookie(req, COOKIE_VISITANTE)
  if (!visitante || !VISITANTE_RE.test(visitante)) {
    visitante = crypto.randomUUID()
    res.cookies.set(COOKIE_VISITANTE, visitante, { maxAge: 365 * 86_400, httpOnly: true, sameSite: 'lax', secure: seguro, path: '/' })
  }
  res.cookies.set(COOKIE_LINK, codigo, { maxAge: DIAS_COOKIE_LINK * 86_400, httpOnly: true, sameSite: 'lax', secure: seguro, path: '/' })

  const { error: erroClique } = await db.from('links_cliques').insert({ link_id: link.id, visitante, dispositivo: dispositivo(ua) })
  if (erroClique) console.error('[l] gravar clique:', erroClique.message)
  return res
}
