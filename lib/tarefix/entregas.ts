import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'

export type Entrega = 'chegou' | 'nao' | null

type Envio = { inscricao_id: string; tag: string; enviado_em: string; recebido_em: string | null }

/**
 * O aviso de cada venda chegou no celular do dono? (regra pura)
 * - 'chegou': algum aparelho dele confirmou;
 * - 'nao': passou 2 min e nenhum confirmou, num aparelho que já confirma
 *   avisos (com o service worker novo desde antes desse envio);
 * - null: não dá para saber (sem envio registrado ou aparelho antigo).
 */
export function entregasDe(registroIds: string[], envios: Envio[], agora: number = Date.now()): Record<string, Entrega> {
  // a partir de quando cada aparelho confirma: o envio mais antigo que ele confirmou
  const confirmaDesde = new Map<string, number>()
  for (const e of envios) {
    if (!e.recebido_em) continue
    const t = new Date(e.enviado_em).getTime()
    const atual = confirmaDesde.get(e.inscricao_id)
    if (atual === undefined || t < atual) confirmaDesde.set(e.inscricao_id, t)
  }
  const res: Record<string, Entrega> = {}
  for (const id of registroIds) {
    const meus = envios.filter((e) => e.tag === `venda-${id}`)
    if (!meus.length) res[id] = null
    else if (meus.some((e) => e.recebido_em)) res[id] = 'chegou'
    else {
      const vencidos = meus.every((e) => agora - new Date(e.enviado_em).getTime() >= 2 * 60_000)
      const daPraSaber = meus.some((e) => {
        const desde = confirmaDesde.get(e.inscricao_id)
        return desde !== undefined && new Date(e.enviado_em).getTime() >= desde
      })
      res[id] = vencidos && daPraSaber ? 'nao' : null
    }
  }
  return res
}

/** Carrega os envios de hoje para os aparelhos do dono e diz o que chegou. */
export async function entregasDasVendas(empresaId: string, registroIds: string[], desdeISO: string): Promise<Record<string, Entrega>> {
  if (!registroIds.length) return {}
  const db = createTarefixAdmin()
  const { data: insc } = await db.from('push_inscricoes').select('id').eq('empresa_id', empresaId).not('dono_id', 'is', null)
  const ids = (insc ?? []).map((i) => i.id as string)
  if (!ids.length) return {}
  const { data: envios } = await db.from('push_envios').select('inscricao_id, tag, enviado_em, recebido_em').in('inscricao_id', ids).gte('enviado_em', desdeISO)
  return entregasDe(registroIds, (envios ?? []) as Envio[])
}
