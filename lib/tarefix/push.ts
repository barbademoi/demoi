import webpush from 'web-push'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { depois } from '@/lib/tarefix/depois'

/**
 * Notificações push do Tarefix (Web Push + VAPID).
 * Chaves VAPID ficam em tarefix.push_config (geradas aqui na primeira vez,
 * sem precisar configurar nada na Vercel). Só o servidor usa este módulo.
 */

export type TipoPush = 'inicio' | 'fechamento' | 'reprovada' | 'resumo' | 'extra' | 'concluida'
export const TIPOS_PUSH: { tipo: TipoPush; rotulo: string; para: 'colaborador' | 'dono' }[] = [
  { tipo: 'inicio', rotulo: 'Na hora de começar cada tarefa', para: 'colaborador' },
  { tipo: 'fechamento', rotulo: '30 min antes do fechamento, se houver pendentes', para: 'colaborador' },
  { tipo: 'reprovada', rotulo: 'Quando uma tarefa for reprovada', para: 'colaborador' },
  { tipo: 'resumo', rotulo: 'Resumo do dia no fechamento', para: 'dono' },
  { tipo: 'concluida', rotulo: 'Cada tarefa concluída pela equipe', para: 'dono' },
  { tipo: 'extra', rotulo: 'Nova tarefa extra para aprovar', para: 'dono' },
]
export const PUSH_PADRAO: Record<TipoPush, boolean> = { inicio: true, fechamento: true, reprovada: true, resumo: true, extra: true, concluida: true }

export function tiposLigados(v: unknown): Record<TipoPush, boolean> {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<TipoPush, unknown>>
  return Object.fromEntries(Object.entries(PUSH_PADRAO).map(([k, d]) => [k, typeof o[k as TipoPush] === 'boolean' ? o[k as TipoPush] : d])) as Record<TipoPush, boolean>
}

type Db = ReturnType<typeof createTarefixAdmin>

/** Chaves VAPID (cria e guarda na primeira vez). */
export async function chavesVapid(db: Db = createTarefixAdmin()): Promise<{ publica: string; privada: string; segredo: string }> {
  const { data } = await db.from('push_config').select('vapid_publico, vapid_privado, segredo_cron').eq('id', 1).maybeSingle()
  if (data?.vapid_publico && data?.vapid_privado) return { publica: data.vapid_publico, privada: data.vapid_privado, segredo: data.segredo_cron }
  const novas = webpush.generateVAPIDKeys()
  // só grava se ainda estiver vazio (duas chamadas ao mesmo tempo não trocam a chave)
  await db.from('push_config').update({ vapid_publico: novas.publicKey, vapid_privado: novas.privateKey }).eq('id', 1).is('vapid_publico', null)
  const { data: final } = await db.from('push_config').select('vapid_publico, vapid_privado, segredo_cron').eq('id', 1).single()
  return { publica: final!.vapid_publico, privada: final!.vapid_privado, segredo: final!.segredo_cron }
}

export type Mensagem = {
  titulo: string
  corpo: string
  url: string
  tag?: string
  /** Aviso de tarefa: fica na tela até mexer, vibra forte e pode ter botões. */
  forte?: boolean
  botoes?: ('feito' | 'adiar')[]
  passe?: string // autoriza os botões (ver acaoPush.ts)
  /** Imagem grande da notificação (ex.: o valor da venda em verde neon). */
  imagem?: string
  /** 'caixa': com o app aberto na tela, toca o cha-ching da venda. */
  som?: 'caixa'
  /** Ícone da notificação (ex.: o do Extrafix nos avisos de venda). */
  icone?: string
}

type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string; app?: string | null; ultimo_enviado_em?: string | null; ultimo_recebido_em?: string | null }

const ICONE_DO_EXTRAFIX = '/extrafix/icone-192.png'

/**
 * Inscrições do dono certas para a marca do aviso: venda → app Extrafix,
 * tarefa → app Tarefix. Se ele não tem o app daquela marca, vai para o que tiver.
 */
export function paraMarca<T extends { app?: string | null }>(inscricoes: T[], marca: 'tarefix' | 'extrafix'): T[] {
  const certas = inscricoes.filter((i) => (i.app === 'extrafix' ? 'extrafix' : 'tarefix') === marca)
  return certas.length ? certas : inscricoes
}

/**
 * Aparelho "mudo": recebeu um aviso há mais de 2 min e não confirmou que mostrou
 * (app apagado, travado ou sem o service worker novo).
 */
export function estaMudo(i: { ultimo_enviado_em?: string | null; ultimo_recebido_em?: string | null }, agora: number = Date.now()): boolean {
  if (!i.ultimo_enviado_em) return false
  const enviado = new Date(i.ultimo_enviado_em).getTime()
  if (agora - enviado < 2 * 60_000) return false
  return !i.ultimo_recebido_em || new Date(i.ultimo_recebido_em).getTime() < enviado
}

/**
 * Para quem mandar um aviso do dono: o app da marca certa; se todos os
 * aparelhos daquele app estão mudos, manda também para os outros (melhor
 * chegar no app errado do que não chegar).
 */
export function alvosDoDono<T extends { app?: string | null; ultimo_enviado_em?: string | null; ultimo_recebido_em?: string | null }>(inscricoes: T[], marca: 'tarefix' | 'extrafix', agora: number = Date.now()): T[] {
  const certas = paraMarca(inscricoes, marca)
  if (certas.length < inscricoes.length && certas.every((i) => estaMudo(i, agora))) return inscricoes
  return certas
}

/** Marca do aviso: os do Extrafix saem com o ícone dele. */
export function marcaDaMensagem(msg: { icone?: string }): 'tarefix' | 'extrafix' {
  return msg.icone === ICONE_DO_EXTRAFIX ? 'extrafix' : 'tarefix'
}

/** Envia para as inscrições dadas; remove as que o navegador invalidou. */
export type FalhaPush = { servico: string; status: number | null; motivo: string }

/** Nome curto do serviço de push (Apple, Google...) a partir do endpoint. */
function servicoDe(endpoint: string): string {
  try {
    const h = new URL(endpoint).hostname
    if (h.includes('apple')) return 'iPhone (Apple)'
    if (h.includes('google') || h.includes('fcm')) return 'Android/Chrome (Google)'
    if (h.includes('mozilla')) return 'Firefox'
    if (h.includes('windows') || h.includes('microsoft')) return 'Edge/Windows'
    return h
  } catch {
    return 'desconhecido'
  }
}

/** Envia e devolve quantos foram aceitos e o motivo de cada falha (registra no log). */
export async function enviarDetalhado(inscricoes: Inscricao[], msg: Mensagem, db: Db = createTarefixAdmin()): Promise<{ ok: number; falhas: FalhaPush[] }> {
  if (inscricoes.length === 0) return { ok: 0, falhas: [] }
  const { publica, privada } = await chavesVapid(db)
  webpush.setVapidDetails('mailto:contato@tarefix.app', publica, privada)
  const payload = JSON.stringify({ titulo: msg.titulo, corpo: msg.corpo, url: msg.url, tag: msg.tag, forte: msg.forte, botoes: msg.botoes, passe: msg.passe, imagem: msg.imagem, som: msg.som, icone: msg.icone })
  let ok = 0
  const aceitas: string[] = []
  const mortas: string[] = []
  const falhas: FalhaPush[] = []
  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, { TTL: 60 * 60, urgency: 'high' })
        ok++
        aceitas.push(i.id)
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string }
        const status = err.statusCode ?? null
        if (status === 404 || status === 410) mortas.push(i.id) // inscrição expirada ou removida
        const falha = { servico: servicoDe(i.endpoint), status, motivo: String(err.body || err.message || '').slice(0, 160) }
        falhas.push(falha)
        console.error('[tarefix push] falhou', i.id, falha.servico, falha.status, falha.motivo)
      }
    })
  )
  if (mortas.length) await db.from('push_inscricoes').delete().in('id', mortas)
  // para a confirmação de entrega: quando este aparelho recebeu o último aviso
  if (aceitas.length) {
    await db.from('push_inscricoes').update({ ultimo_enviado_em: new Date().toISOString() }).in('id', aceitas)
    // cada envio, para saber se aquele aviso chegou (o celular confirma pela tag)
    if (msg.tag) await db.from('push_envios').insert(aceitas.map((id) => ({ inscricao_id: id, tag: msg.tag as string })))
  }
  return { ok, falhas }
}

export async function enviar(inscricoes: Inscricao[], msg: Mensagem, db: Db = createTarefixAdmin()): Promise<number> {
  return (await enviarDetalhado(inscricoes, msg, db)).ok
}

/** Marca como enviado; devolve false se a chave já existia (não enviar de novo). */
export async function marcarEnviado(chave: string, empresaId: string, db: Db = createTarefixAdmin()): Promise<boolean> {
  const { error } = await db.from('push_enviados').insert({ chave, empresa_id: empresaId })
  return !error
}

export async function inscricoesDoColaborador(colaboradorId: string, db: Db = createTarefixAdmin()) {
  const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth').eq('colaborador_id', colaboradorId)
  return (data ?? []) as Inscricao[]
}

export async function inscricoesDosDonos(empresaId: string, db: Db = createTarefixAdmin()) {
  const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth, app, ultimo_enviado_em, ultimo_recebido_em').eq('empresa_id', empresaId).not('dono_id', 'is', null)
  return (data ?? []) as Inscricao[]
}

/** Atalho: manda para o colaborador se o tipo estiver ligado na empresa. Nunca lança erro. */
export async function avisarColaborador(empresa: { id: string; push_tipos?: unknown }, colaboradorId: string, tipo: TipoPush, msg: Mensagem) {
  try {
    if (!tiposLigados(empresa.push_tipos)[tipo]) return
    const db = createTarefixAdmin()
    await enviar(await inscricoesDoColaborador(colaboradorId, db), msg, db)
  } catch (e) {
    console.error('[tarefix push] colaborador', e)
  }
}

/** Atalho: manda para os donos da empresa se o tipo estiver ligado. Nunca lança erro. */
export async function avisarDonos(empresa: { id: string; push_tipos?: unknown }, tipo: TipoPush, msg: Mensagem, garantir = false) {
  try {
    if (!tiposLigados(empresa.push_tipos)[tipo]) return
    const db = createTarefixAdmin()
    const todas = await inscricoesDosDonos(empresa.id, db)
    const alvos = alvosDoDono(todas, marcaDaMensagem(msg))
    await enviar(alvos, msg, db)
    // aviso importante (venda): insiste até um aparelho do dono confirmar
    if (garantir && msg.tag) depois(garantirEntregaAoDono(todas, alvos, msg, db))
  } catch (e) {
    console.error('[tarefix push] dono', e)
  }
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Algum destes aparelhos confirmou o aviso com esta tag? */
export async function algumConfirmou(ids: string[], tag: string, db: Db = createTarefixAdmin()): Promise<boolean> {
  if (!ids.length) return false
  const { data } = await db.from('push_envios').select('id').in('inscricao_id', ids).eq('tag', tag).not('recebido_em', 'is', null).limit(1)
  return Boolean(data?.length)
}

/**
 * O iPhone às vezes não entrega uma notificação (economia de bateria, sem
 * rede naquele instante). Sem confirmação em 12 s, manda de novo para o mesmo
 * app (mesma tag: se o primeiro aparecer, o segundo só substitui); em 30 s,
 * manda também para os outros aparelhos do dono.
 */
export async function garantirEntregaAoDono(todas: Inscricao[], alvos: Inscricao[], msg: Mensagem, db: Db = createTarefixAdmin(), espera = { primeira: 12_000, segunda: 18_000 }) {
  const tag = msg.tag as string
  const ids = todas.map((i) => i.id)
  await pausa(espera.primeira)
  if (await algumConfirmou(ids, tag, db)) return 'chegou'
  await enviar(alvos, msg, db)
  await pausa(espera.segunda)
  if (await algumConfirmou(ids, tag, db)) return 'chegou na segunda'
  const outros = todas.filter((i) => !alvos.some((a) => a.id === i.id))
  if (outros.length) await enviar(outros, msg, db)
  return outros.length ? 'mandado para os outros aparelhos' : 'sem outros aparelhos'
}
