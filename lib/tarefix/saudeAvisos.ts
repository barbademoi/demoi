/**
 * O DONO ESTÁ RECEBENDO OS AVISOS?
 *
 * O servidor da Apple ou do Google aceita o aviso mesmo quando o celular não
 * mostra (app apagado da tela de início, notificações desligadas nos ajustes).
 * O app confirma cada aviso que mostrou (push_envios.recebido_em, gravado por
 * /tarefix/api/push/recebido). Aqui olhamos essas confirmações para avisar o
 * dono no topo do painel: antes ele só via isso na tela de Configurações, e
 * passava dias sem saber das vendas da equipe.
 */
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { aparelhosDoDono2 } from '@/lib/tarefix/donoPelo2'

export type SituacaoAvisos =
  | { tipo: 'ok' }
  /** nenhum celular do dono inscrito */
  | { tipo: 'nenhum' }
  /** inscrito, mas os avisos pararam de aparecer (perdidos: nos últimos 7 dias) */
  | { tipo: 'mudo'; desde: string; perdidos: number }

type Aparelho = { id: string; ultimo_recebido_em: string | null }
type Envio = { inscricao_id: string; tag: string; enviado_em: string; recebido_em: string | null }

const MINUTO = 60_000
const HORA = 60 * MINUTO
/** algum celular do dono mostrou um aviso há menos que isso: está tudo bem */
export const CONFIRMOU_HA_POUCO = 24 * HORA
/** só chama de "parou" com pelo menos tantos avisos sem aparecer... */
export const MINIMO_PERDIDOS = 3
/** ...e o primeiro deles há pelo menos tanto tempo (celular desligado uma noite não conta) */
export const PERDIDO_HA = 12 * HORA
/** folga para o celular sem rede confirmar depois */
const FOLGA = 10 * MINUTO

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0)

/** Regra pura (testável): os aparelhos do dono e os avisos dos últimos dias. */
export function avaliarAvisos(aparelhos: Aparelho[], envios: Envio[], agora: number = Date.now()): SituacaoAvisos {
  if (!aparelhos.length) return { tipo: 'nenhum' }
  const confirmou = Math.max(0, ...aparelhos.map((a) => ms(a.ultimo_recebido_em)), ...envios.map((e) => ms(e.recebido_em)))
  if (agora - confirmou < CONFIRMOU_HA_POUCO) return { tipo: 'ok' }
  // o mesmo aviso vai para cada celular (e às vezes de novo): conta pela tag
  const mostradas = new Set(envios.filter((e) => e.recebido_em).map((e) => e.tag))
  const perdidas = new Map<string, number>()
  for (const e of envios) {
    const quando = ms(e.enviado_em)
    if (e.recebido_em || mostradas.has(e.tag) || quando <= confirmou || agora - quando < FOLGA) continue
    perdidas.set(e.tag, Math.min(perdidas.get(e.tag) ?? quando, quando))
  }
  if (perdidas.size < MINIMO_PERDIDOS) return { tipo: 'ok' }
  const primeiro = Math.min(...Array.from(perdidas.values()))
  if (agora - primeiro < PERDIDO_HA) return { tipo: 'ok' }
  // "desde": a última vez que um aviso apareceu (o envio mais antigo olhado é de 7 dias atrás)
  return { tipo: 'mudo', desde: new Date(confirmou || primeiro).toISOString(), perdidos: perdidas.size }
}

/** Situação dos avisos deste dono (na principal: o mesmo celular vale para todas as unidades). */
export async function situacaoAvisosDono(principalId: string, donoId: string, agora: number = Date.now()): Promise<SituacaoAvisos> {
  try {
    // quem usa o BarberMeta 2.0 recebe os avisos de tarefas lá (lib/tarefix/donoPelo2.ts)
    if ((await aparelhosDoDono2(principalId)).length) return { tipo: 'ok' }
    const db = createTarefixAdmin()
    const { data: aparelhos, error } = await db.from('push_inscricoes').select('id, ultimo_recebido_em').eq('empresa_id', principalId).eq('dono_id', donoId)
    if (error) return { tipo: 'ok' }
    if (!aparelhos?.length) return { tipo: 'nenhum' }
    const desde = new Date(agora - 7 * 24 * HORA).toISOString()
    const { data: envios, error: e2 } = await db
      .from('push_envios')
      .select('inscricao_id, tag, enviado_em, recebido_em')
      .in(
        'inscricao_id',
        aparelhos.map((a) => a.id)
      )
      .gte('enviado_em', desde)
      .order('enviado_em', { ascending: false })
      .limit(1000)
    if (e2) return { tipo: 'ok' }
    return avaliarAvisos(aparelhos as Aparelho[], (envios ?? []) as Envio[], agora)
  } catch (e) {
    console.error('[tarefix avisos] situação do dono:', e)
    return { tipo: 'ok' }
  }
}
