import webpush from 'web-push'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { depois } from '@/lib/tarefix/depois'
import { mensagemDaUnidade } from '@/lib/tarefix/unidades'
import { entregarPush } from '@/lib/push/rede'
import { avisarDonoPelo2 } from '@/lib/tarefix/donoPelo2'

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

type Chaves = { publica: string; privada: string; segredo: string }

// As chaves não mudam (trocar a pública cala todos os aparelhos): guardar por
// alguns minutos poupa uma consulta ao banco em CADA aviso de uma rodada.
const GUARDA_CHAVES_MS = 10 * 60_000
let chavesGuardadas: { valor: Chaves; ate: number } | null = null

/** Chaves VAPID (cria e guarda na primeira vez). */
export async function chavesVapid(db: Db = createTarefixAdmin()): Promise<Chaves> {
  if (chavesGuardadas && chavesGuardadas.ate > Date.now()) return chavesGuardadas.valor
  const valor = await lerChavesVapid(db)
  chavesGuardadas = { valor, ate: Date.now() + GUARDA_CHAVES_MS }
  return valor
}

async function lerChavesVapid(db: Db): Promise<Chaves> {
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
 * Para quem mandar um aviso do dono: só o app da marca certa (venda → Extrafix,
 * tarefa → Tarefix). Sem misturar: se ele não tem o app daquela marca, vai
 * para o que tiver.
 */
export function alvosDoDono<T extends { app?: string | null }>(inscricoes: T[], marca: 'tarefix' | 'extrafix'): T[] {
  return paraMarca(inscricoes, marca)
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
  // a assinatura vai em CADA envio: setVapidDetails é global no web-push e o
  // BarberMeta (outra chave) roda no mesmo servidor ao mesmo tempo
  const vapidDetails = { subject: 'mailto:contato@tarefix.app', publicKey: publica, privateKey: privada }
  const payload = JSON.stringify({ titulo: msg.titulo, corpo: msg.corpo, url: msg.url, tag: msg.tag, forte: msg.forte, botoes: msg.botoes, passe: msg.passe, imagem: msg.imagem, som: msg.som, icone: msg.icone })
  let ok = 0
  const aceitas: string[] = []
  const mortas: string[] = []
  const falhas: FalhaPush[] = []
  await Promise.all(
    inscricoes.map(async (i) => {
      try {
        await entregarPush({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, payload, { TTL: 60 * 60, urgency: 'high', vapidDetails })
        ok++
        aceitas.push(i.id)
      } catch (e) {
        const err = e as { statusCode?: number; body?: string; message?: string; code?: string }
        const status = err.statusCode ?? null
        if (status === 404 || status === 410) mortas.push(i.id) // inscrição expirada ou removida
        const falha = { servico: servicoDe(i.endpoint), status, motivo: String(err.body || err.message || err.code || '').slice(0, 160) }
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

/** Marca várias chaves numa consulta só e devolve as que ainda não tinham sido marcadas (as que devem sair agora). */
export async function marcarVarios(chaves: string[], empresaId: string, db: Db = createTarefixAdmin()): Promise<Set<string>> {
  const unicas = Array.from(new Set(chaves))
  if (!unicas.length) return new Set()
  const { data, error } = await db
    .from('push_enviados')
    .upsert(unicas.map((chave) => ({ chave, empresa_id: empresaId })), { onConflict: 'chave', ignoreDuplicates: true })
    .select('chave')
  if (error) return new Set()
  return new Set(((data ?? []) as { chave: string }[]).map((r) => r.chave))
}

export async function inscricoesDoColaborador(colaboradorId: string, db: Db = createTarefixAdmin()) {
  const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth').eq('colaborador_id', colaboradorId)
  return (data ?? []) as Inscricao[]
}

/**
 * Aparelhos do dono que recebem os avisos desta empresa. Numa unidade, são os
 * do dono da principal (a inscrição do dono fica na principal). `unidade` é o
 * nome para pôr no aviso quando o dono tem mais de uma barbearia (senão null).
 */
export async function donosDaEmpresa(empresaId: string, db: Db = createTarefixAdmin()): Promise<{ inscricoes: Inscricao[]; unidade: string | null }> {
  const { data: e, error } = await db.from('empresas').select('nome, matriz_id').eq('id', empresaId).maybeSingle()
  const matriz = !error && e?.matriz_id ? (e.matriz_id as string) : null
  let unidade: string | null = null
  if (!error && e) {
    if (matriz) unidade = e.nome as string
    else {
      const { count } = await db.from('empresas').select('id', { count: 'exact', head: true }).eq('matriz_id', empresaId)
      if (count) unidade = e.nome as string
    }
  }
  const ids = matriz ? [empresaId, matriz] : [empresaId]
  const { data } = await db.from('push_inscricoes').select('id, endpoint, p256dh, auth, app, ultimo_enviado_em, ultimo_recebido_em').in('empresa_id', ids).not('dono_id', 'is', null)
  return { inscricoes: (data ?? []) as Inscricao[], unidade }
}

export async function inscricoesDosDonos(empresaId: string, db: Db = createTarefixAdmin()) {
  return (await donosDaEmpresa(empresaId, db)).inscricoes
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
    const { inscricoes: todas, unidade } = await donosDaEmpresa(empresa.id, db)
    const marca = marcaDaMensagem(msg)
    const alvos = alvosDoDono(todas, marca)
    const final = mensagemDaUnidade(msg, empresa.id, unidade)
    // tarefas, extras e mentoria: primeiro no BarberMeta 2.0; chegou lá, não repete no app antigo
    // (as vendas já passam pelo 2.0 antes de chegar aqui: ver lib/bm2/turboAvisos.ts)
    if (marca === 'tarefix' && (await avisarDonoPelo2(empresa.id, final)) > 0) return
    await enviar(alvos, final, db)
    // aviso importante (venda): insiste até um aparelho do dono confirmar
    if (garantir && final.tag) depois(garantirEntregaAoDono(todas, alvos, final, db))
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
 * O iPhone às vezes segura uma notificação. Sem confirmação em 30 s, manda de
 * novo para o MESMO app (nunca para o app da outra marca). Se o primeiro
 * aparecer junto, o próprio celular apaga o anterior (mesma tag).
 */
export async function garantirEntregaAoDono(todas: Inscricao[], alvos: Inscricao[], msg: Mensagem, db: Db = createTarefixAdmin(), espera = { primeira: 30_000 }) {
  const tag = msg.tag as string
  await pausa(espera.primeira)
  if (await algumConfirmou(alvos.map((i) => i.id), tag, db)) return 'chegou'
  await enviar(alvos, msg, db)
  return 'mandado de novo'
}
