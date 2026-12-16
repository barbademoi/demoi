/**
 * AVISOS DE TAREFAS DO DONO PELO BARBERMETA 2.0
 *
 * O dono que usa o 2.0 liga os avisos lá (push_inscricoes.origem = 'bm2',
 * chave usuario_id). O Tarefix mandava os avisos de tarefas só para os
 * aparelhos inscritos no app antigo (tarefix.push_inscricoes), então o
 * celular com o 2.0 não recebia nada das tarefas.
 *
 * Aqui: os donos de uma barbearia do Tarefix (tarefix.donos, na principal)
 * → os aparelhos deles no 2.0. Quem chama manda primeiro por aqui e só usa o
 * app antigo quando nenhum aparelho do 2.0 recebeu (mesma regra das vendas do
 * Turbo): assim o dono não recebe o mesmo aviso em dobro.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush } from '@/lib/push/config'
import { enviarPara, type Inscricao as Aparelho2 } from '@/lib/push/enviar'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { painelParaV2 } from '@/lib/tarefix/rotaV2'
import type { Mensagem } from '@/lib/tarefix/push'

export type { Aparelho2 }

/** Aparelhos do 2.0 por dono (usuario_id), de cada empresa principal do Tarefix. */
export type MapaDonos2 = Map<string, Map<string, Aparelho2[]>>

type LinhaAparelho = Aparelho2 & { usuario_id: string }

async function aparelhosDosUsuarios(ids: string[]): Promise<Map<string, Aparelho2[]>> {
  const porDono = new Map<string, Aparelho2[]>()
  if (!ids.length) return porDono
  const { data, error } = await createAdminClient()
    .from('push_inscricoes')
    .select('id, endpoint, p256dh, auth, falhas, usuario_id')
    .eq('origem', 'bm2')
    .in('usuario_id', ids)
  if (error) {
    console.error('[tarefix 2.0] não deu pra ler os aparelhos do dono:', error)
    return porDono
  }
  const vistos = new Set<string>()
  for (const l of (data ?? []) as LinhaAparelho[]) {
    if (vistos.has(l.endpoint)) continue // o mesmo celular inscrito em duas barbearias recebe uma vez
    vistos.add(l.endpoint)
    const lista = porDono.get(l.usuario_id) ?? []
    lista.push({ id: l.id, endpoint: l.endpoint, p256dh: l.p256dh, auth: l.auth, falhas: l.falhas })
    porDono.set(l.usuario_id, lista)
  }
  return porDono
}

/** Para a rodada dos lembretes: todos os donos com aparelho no 2.0, numa leitura só. */
export async function mapaDonos2(): Promise<MapaDonos2> {
  const mapa: MapaDonos2 = new Map()
  try {
    const { data } = await createTarefixAdmin().from('donos').select('id, empresa_id')
    const donos = (data ?? []) as { id: string; empresa_id: string }[]
    const aparelhos = await aparelhosDosUsuarios(donos.map((d) => d.id))
    for (const d of donos) {
      const lista = aparelhos.get(d.id)
      if (!lista?.length) continue
      const daEmpresa = mapa.get(d.empresa_id) ?? new Map<string, Aparelho2[]>()
      daEmpresa.set(d.id, lista)
      mapa.set(d.empresa_id, daEmpresa)
    }
  } catch (e) {
    console.error('[tarefix 2.0] donos com o 2.0:', e)
  }
  return mapa
}

/** Todos os aparelhos do 2.0 dos donos de uma empresa (ou só de um dono). */
export function aparelhosDaEmpresa(mapa: MapaDonos2, principalId: string, donoId?: string | null): Aparelho2[] {
  const daEmpresa = mapa.get(principalId)
  if (!daEmpresa) return []
  if (donoId) return daEmpresa.get(donoId) ?? []
  return Array.from(daEmpresa.values()).flat()
}

const GUARDA_MS = 60_000
const guardado = new Map<string, { quando: number; aparelhos: Aparelho2[] }>()

/** Fora da rodada (tarefa concluída, extra para aprovar...): os aparelhos do 2.0 dos donos desta empresa. */
export async function aparelhosDoDono2(empresaId: string): Promise<Aparelho2[]> {
  const g = guardado.get(empresaId)
  if (g && Date.now() - g.quando < GUARDA_MS) return g.aparelhos
  const db = createTarefixAdmin()
  const { data: e } = await db.from('empresas').select('id, matriz_id').eq('id', empresaId).maybeSingle()
  const principal = ((e as { matriz_id?: string | null } | null)?.matriz_id ?? empresaId) as string
  const { data: donos } = await db.from('donos').select('id').eq('empresa_id', principal)
  const porDono = await aparelhosDosUsuarios(((donos ?? []) as { id: string }[]).map((d) => d.id))
  const aparelhos = Array.from(porDono.values()).flat()
  guardado.set(empresaId, { quando: Date.now(), aparelhos })
  return aparelhos
}

/** O link do aviso dentro do 2.0 (as telas do Tarefix abrem em /v2/tarefix). */
export function linkNo2(url: string | undefined): string {
  if (!url) return '/v2/tarefix'
  return painelParaV2(url) ?? url
}

/** Manda para os aparelhos do 2.0. Devolve quantos receberam (0 = use o app antigo). */
export async function mandarAoDonoPelo2(aparelhos: Aparelho2[], msg: Mensagem): Promise<number> {
  if (!aparelhos.length) return 0
  try {
    const admin = createAdminClient()
    const cfg = await configPush(admin)
    if (!cfg) return 0
    const r = await enviarPara(admin, aparelhos, {
      titulo: msg.titulo,
      corpo: msg.corpo,
      url: linkNo2(msg.url),
      tag: msg.tag ?? `tarefix-${Date.now()}`,
    }, cfg)
    return r.entregues
  } catch (e) {
    console.error('[tarefix 2.0] aviso ao dono:', e)
    return 0
  }
}

/** Atalho fora da rodada: acha os aparelhos e manda. */
export async function avisarDonoPelo2(empresaId: string, msg: Mensagem): Promise<number> {
  try {
    return await mandarAoDonoPelo2(await aparelhosDoDono2(empresaId), msg)
  } catch (e) {
    console.error('[tarefix 2.0] aviso ao dono:', e)
    return 0
  }
}
