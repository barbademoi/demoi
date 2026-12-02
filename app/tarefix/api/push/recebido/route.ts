import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'

// perto do banco (Supabase em us-west-2), como o resto do Tarefix
export const preferredRegion = 'pdx1'

/**
 * Confirmação de entrega: o service worker do celular chama aqui logo depois
 * de mostrar uma notificação. Marca o aparelho como "recebeu agora".
 */
export async function POST(req: Request) {
  try {
    const { endpoint } = (await req.json()) as { endpoint?: unknown }
    if (typeof endpoint === 'string' && endpoint.startsWith('https://') && endpoint.length <= 1000) {
      await createTarefixAdmin().from('push_inscricoes').update({ ultimo_recebido_em: new Date().toISOString() }).eq('endpoint', endpoint)
    }
  } catch {
    /* confirmação nunca quebra nada */
  }
  return new Response(null, { status: 204 })
}
