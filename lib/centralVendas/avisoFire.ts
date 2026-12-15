/**
 * Demôi Fire · avisos do admin.
 *
 * Vão para dois lugares:
 *   1. o app Demôi Fire (tarefix.fire_inscricoes, service worker /fire/sw.js);
 *   2. o BarberMeta 2.0 do ADMIN 2 (os aparelhos dele em push_inscricoes),
 *      com o link da tela equivalente dentro do 2.0 (/v2/fire/...). É onde o
 *      admin usa a Fire agora, sem precisar do app separado.
 * As chaves VAPID são as do BarberMeta (mesmo site). Endereço morto (404/410)
 * sai da lista.
 *
 * inscritos = 0 quer dizer que nenhum dos dois tem os avisos ligados: quem
 * chama segue o caminho antigo, para nenhuma venda passar em branco.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { configPush } from '@/lib/push/config'
import { assinaturaVapid, enviarPara, type Inscricao } from '@/lib/push/enviar'
import { entregarPush } from '@/lib/push/rede'
import { ORIGEM_ADMIN2 } from '@/lib/bm2/acesso'
import { paraFireV2 } from '@/lib/centralVendas/rotaV2'
import type { Mensagem } from '@/lib/push/mensagens'

export const ICONE_FIRE = '/fire/icone-192.png'
const MAX_FALHAS = 5

type LinhaFire = { id: string; endpoint: string; p256dh: string; auth: string; falhas: number }

export async function avisarFire(m: Mensagem, so?: { endpoint: string }): Promise<{ inscritos: number; entregues: number }> {
  const [app, v2] = await Promise.all([
    avisarNoAppFire(m, so),
    // teste de um aparelho do app Fire (so): só ele
    so ? Promise.resolve({ inscritos: 0, entregues: 0 }) : avisarNo2(m),
  ])
  return { inscritos: app.inscritos + v2.inscritos, entregues: app.entregues + v2.entregues }
}

/**
 * Os aparelhos do BarberMeta dos ADMIN 2 do admin: logins do 2.0
 * (`origem = bm2_admin2`) na mesma barbearia de um login do admin.
 */
export async function aparelhosDoAdmin2(): Promise<Inscricao[]> {
  try {
    const { data: admins } = await createTarefixAdmin().from('admins').select('user_id')
    const ids = (admins ?? []).map((a) => a.user_id as string).filter(Boolean)
    if (!ids.length) return []
    const db = createAdminClient()
    const { data: donos } = await db.from('usuarios').select('barbearia_id').in('id', ids)
    const casas = Array.from(new Set(((donos ?? []) as { barbearia_id: string | null }[]).map((d) => d.barbearia_id).filter(Boolean))) as string[]
    if (!casas.length) return []
    const { data: logins } = await db.from('usuarios').select('id').in('barbearia_id', casas).eq('origem', ORIGEM_ADMIN2)
    const ids2 = ((logins ?? []) as { id: string }[]).map((u) => u.id)
    if (!ids2.length) return []
    const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth, falhas').in('usuario_id', ids2)
    return (data ?? []) as Inscricao[]
  } catch (e) {
    console.error('[fire] aparelhos do admin 2:', (e as Error).message)
    return []
  }
}

/** O aviso no BarberMeta 2.0 do admin 2, com o link da Fire dentro do 2.0. */
async function avisarNo2(m: Mensagem): Promise<{ inscritos: number; entregues: number }> {
  const lista = await aparelhosDoAdmin2()
  if (!lista.length) return { inscritos: 0, entregues: 0 }
  const admin = createAdminClient()
  const cfg = await configPush(admin)
  if (!cfg) return { inscritos: lista.length, entregues: 0 }
  const msg: Mensagem = { ...m, url: (m.url && paraFireV2(m.url)) || '/v2/fire', icone: m.icone ?? ICONE_FIRE }
  const r = await enviarPara(admin, lista, msg, cfg)
  return { inscritos: lista.length, entregues: r.entregues }
}

/** O aviso no app Demôi Fire (todos os aparelhos, ou só o do teste). */
async function avisarNoAppFire(m: Mensagem, so?: { endpoint: string }): Promise<{ inscritos: number; entregues: number }> {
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
  const vapidDetails = assinaturaVapid(cfg)

  const carga = JSON.stringify({ titulo: m.titulo, corpo: m.corpo, url: m.url, tag: m.tag, icone: m.icone ?? ICONE_FIRE })
  let entregues = 0
  await Promise.all(lista.map(async (ins) => {
    try {
      // 12 h: o aviso de venda ainda vale de manhã se o celular passou a noite desligado
      await entregarPush({ endpoint: ins.endpoint, keys: { p256dh: ins.p256dh, auth: ins.auth } }, carga, { TTL: 12 * 60 * 60, vapidDetails })
      entregues++
      await db.from('fire_inscricoes').update({ ultimo_envio: new Date().toISOString(), falhas: 0 }).eq('id', ins.id)
    } catch (err) {
      const status = (err as { statusCode?: number })?.statusCode
      console.error('[fire] falha ao entregar:', status ?? err)
      // sem resposta do serviço (rede, nome, tempo esgotado): não é culpa do aparelho
      if (typeof status !== 'number') return
      if (status === 404 || status === 410 || (ins.falhas ?? 0) + 1 >= MAX_FALHAS) {
        await db.from('fire_inscricoes').delete().eq('id', ins.id)
      } else {
        await db.from('fire_inscricoes').update({ falhas: (ins.falhas ?? 0) + 1 }).eq('id', ins.id)
      }
    }
  }))
  return { inscritos: lista.length, entregues }
}
