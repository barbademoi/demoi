'use server'

import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { enviarFechamento, type ResultadoFechamento } from '@/lib/centralVendas/fechamentoServidor'

/** O botão de teste: manda agora o fechamento de ontem (mesmo que o das 8h já tenha saído). */
export async function fechamentoAgoraAcao(): Promise<ResultadoFechamento> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user || !(await usuarioEhAdminFire(user))) return { ok: false, erro: 'Sem permissão.' }
  return enviarFechamento(new Date(), { forcar: true })
}
