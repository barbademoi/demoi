import { createClient } from '@supabase/supabase-js'
import { fetchLimitado } from '@/lib/servidor/fetchLimitado'

export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    // limite de conexões simultâneas: ver lib/servidor/fetchLimitado.ts
    { global: { fetch: fetchLimitado } },
  )
}
