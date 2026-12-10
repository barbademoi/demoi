import { NextResponse, type NextRequest } from 'next/server'
import { createTarefixServer, COOKIE_UNIDADE } from '@/lib/tarefix/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { listarUnidades } from '@/lib/tarefix/dono'
import { destinoSeguro } from '@/lib/tarefix/unidades'

export const dynamic = 'force-dynamic'

/**
 * Abre uma barbearia do dono neste aparelho e segue para `para`.
 * Usada pelo seletor de unidade e pelos links das notificações.
 * Só aceita a principal ou uma unidade do próprio dono.
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const para = destinoSeguro(req.nextUrl.searchParams.get('para'))
  const {
    data: { user },
  } = await createTarefixServer().auth.getUser()
  if (!user) return NextResponse.redirect(new URL('/tarefix/entrar', req.url))

  const db = createTarefixAdmin()
  const { data: dono } = await db.from('donos').select('empresa_id').eq('id', user.id).maybeSingle()
  if (!dono) return NextResponse.redirect(new URL('/tarefix/painel', req.url))

  const id = String(params.id ?? '').toLowerCase()
  const res = NextResponse.redirect(new URL(para, req.url))
  res.headers.set('Cache-Control', 'no-store')
  if (id === dono.empresa_id) {
    res.cookies.delete(COOKIE_UNIDADE) // principal: sem cookie
  } else {
    const u = (await listarUnidades(dono.empresa_id, db)).find((x) => x.id === id)
    if (!u) return res
    if (u.vencida) {
      // venceu: não abre; vai para Unidades com a renovação
      const unidades = para.startsWith('/v2/') ? '/v2/tarefix/unidades?renovar=1' : '/tarefix/painel/unidades?renovar=1'
      const r = NextResponse.redirect(new URL(unidades, req.url))
      r.headers.set('Cache-Control', 'no-store')
      return r
    }
    res.cookies.set(COOKIE_UNIDADE, id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 })
  }
  return res
}
