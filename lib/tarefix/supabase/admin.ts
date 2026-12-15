import { createClient } from '@supabase/supabase-js'
import { fetchLimitado } from '@/lib/servidor/fetchLimitado'

/**
 * Service role — IGNORA RLS. Só no servidor, schema "tarefix".
 * Usado em todo acesso do COLABORADOR (que não tem Supabase Auth): as rotas
 * validam token + sessão do PIN e então usam este cliente, sempre filtrando
 * por empresa_id/colaborador_id na mão.
 *
 * Sempre sem cache: no Next 14, uma página `force-dynamic` que não lê cookies
 * (ex.: /extrafix/comprar/obrigado) guardaria as leituras do banco no Data
 * Cache e mostraria dado velho.
 */
const semCache: typeof fetch = (url, init) => fetchLimitado(url, { ...init, cache: 'no-store' })

export function createTarefixAdmin() {
  if (typeof window !== 'undefined') throw new Error('createTarefixAdmin só no servidor')
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    db: { schema: 'tarefix' },
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: semCache },
  })
}
