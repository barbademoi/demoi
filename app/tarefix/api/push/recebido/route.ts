import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'

// perto do banco (Supabase em us-west-2), como o resto do Tarefix
export const preferredRegion = 'pdx1'

/**
 * Confirmação de entrega: o service worker do celular chama aqui logo depois
 * de mostrar uma notificação. Marca o aparelho como "recebeu agora".
 */
export async function POST(req: Request) {
  try {
    const { endpoint, tag } = (await req.json()) as { endpoint?: unknown; tag?: unknown }
    if (typeof endpoint === 'string' && endpoint.startsWith('https://') && endpoint.length <= 1000) {
      const db = createTarefixAdmin()
      const agora = new Date().toISOString()
      const { data: insc } = await db.from('push_inscricoes').update({ ultimo_recebido_em: agora }).eq('endpoint', endpoint).select('id').maybeSingle()
      if (insc && typeof tag === 'string' && tag.length <= 200) await db.from('push_envios').update({ recebido_em: agora }).eq('inscricao_id', insc.id).eq('tag', tag).is('recebido_em', null)
    }
  } catch {
    /* confirmação nunca quebra nada */
  }
  return new Response(null, { status: 204 })
}
