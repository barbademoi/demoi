import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'

/** Cookie (por aparelho) com a unidade aberta pelo dono. */
export const COOKIE_UNIDADE = 'tf_unidade'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A unidade escolhida neste aparelho (só o formato; quem valida é o banco). */
export function unidadeDoCookie(): string | null {
  const v = cookies().get(COOKIE_UNIDADE)?.value ?? ''
  return UUID.test(v) ? v.toLowerCase() : null
}

/**
 * Cliente do servidor com a sessão do DONO (respeita RLS), schema "tarefix".
 * Manda a unidade aberta no cabeçalho x-tarefix-unidade: tarefix.minha_empresa()
 * só aceita uma unidade do próprio dono e, sem ele, usa a empresa principal.
 */
export function createTarefixServer() {
  const cookieStore = cookies()
  const unidade = unidadeDoCookie()
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      db: { schema: 'tarefix' },
      global: unidade ? { headers: { 'x-tarefix-unidade': unidade } } : undefined,
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
          } catch {
            // Server Component: o middleware cuida do refresh da sessão.
          }
        },
      },
    }
  )
}
