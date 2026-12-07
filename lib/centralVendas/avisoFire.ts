/**
 * Demôi Fire · avisos do admin no app próprio.
 *
 * Os aparelhos ficam em tarefix.fire_inscricoes (inscritos de dentro do app
 * Demôi Fire, service worker /fire/sw.js). As chaves VAPID são as do
 * BarberMeta (mesmo site). Endereço morto (404/410) sai da lista.
 *
 * inscritos = 0 quer dizer que o Fire ainda não foi instalado com os avisos
 * ligados: quem chama segue o caminho antigo, para nenhuma venda passar em
 * branco.
 */

import { sendNotification } from 'web-push'
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { configPush } from '@/lib/push/config'
import { prepararVapid } from '@/lib/push/enviar'
import type { Mensagem } from '@/lib/push/mensagens'

export const ICONE_FIRE = '/fire/icone-192.png'
const MAX_FALHAS = 5

type LinhaFire = { id: string; endpoint: string; p256dh: string; auth: string; falhas: number }

export async function avisarFire(m: Mensagem, so?: { endpoint: string }): Promise<{ inscritos: number; entregues: number }> {
  const db = createTarefixAdmin()
  let q = db.from('fire_inscricoes').select('id, endpoint, p256dh, auth, falhas')
  if (so) q = q.eq('endpoint', so.endpoint)
  const { data, error } = await q
  if (error) {
    console.error('[fire] ler aparelhos:', error.message)
    return { inscritos: 0, entregues: 0 }
  }
  const lista = (data ?? []) as LinhaFire[]
  if (!lista.length) return { inscritos: 0, entregues: 0 }

  const cfg = await configPush(createAdminClient())
  if (!cfg) return { inscritos: lista.length, entregues: 0 }
  prepararVapid(cfg)

  const carga = JSON.stringify({ titulo: m.titulo, corpo: m.corpo, url: m.url, tag: m.tag, icone: m.icone ?? ICONE_FIRE })
  let entregues = 0
  await Promise.all(lista.map(async (ins) => {
    try {
      // 12 h: o aviso de venda ainda vale de manhã se o celular passou a noite desligado
      await sendNotification({ endpoint: ins.endpoint, keys: { p256dh: ins.p256dh, auth: ins.auth } }, carga, { TTL: 12 * 60 * 60 })
      entregues++
      await db.from('fire_inscricoes').update({ ultimo_envio: new Date().toISOString(), falhas: 0 }).eq('id', ins.id)
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode
      if (status === 404 || status === 410 || (ins.falhas ?? 0) + 1 >= MAX_FALHAS) {
        await db.from('fire_inscricoes').delete().eq('id', ins.id)
      } else {
        await db.from('fire_inscricoes').update({ falhas: (ins.falhas ?? 0) + 1 }).eq('id', ins.id)
      }
      console.error('[fire] falha ao entregar:', status ?? err)
    }
  }))
  return { inscritos: lista.length, entregues }
}
