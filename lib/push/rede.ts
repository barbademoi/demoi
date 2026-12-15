/**
 * REDE DOS AVISOS — uma conexão só para todos os envios de push.
 *
 * ── POR QUE EXISTE ──────────────────────────────────────────────────────────
 * Nos horários de pico (abertura, viradas de hora) o lembrete do Tarefix, o
 * BarberMeta e o Demôi Fire mandam centenas de avisos ao mesmo tempo. Cada
 * `sendNotification` perguntava o endereço de web.push.apple.com ou
 * fcm.googleapis.com ao sistema de nomes, e a função da Vercel recusava parte
 * das perguntas com `getaddrinfo EBUSY`: o aviso não saía e ninguém tentava de
 * novo.
 *
 * Aqui:
 * - o endereço de cada serviço é perguntado UMA vez e guardado por 5 minutos
 *   (perguntas simultâneas esperam a mesma resposta);
 * - os envios usam um agente com conexões reaproveitadas;
 * - no máximo LIMITE envios ao mesmo tempo nesta instância;
 * - erro de rede passageiro (EBUSY, conexão caída, 429/5xx) tenta de novo.
 */

import dns from 'node:dns'
import https from 'node:https'
import { sendNotification, type PushSubscription, type RequestOptions, type SendResult } from 'web-push'

type Endereco = { address: string; family: number }

const VALIDADE_MS = 5 * 60 * 1000
const enderecos = new Map<string, { quando: number; lista: Endereco[] }>()
const perguntando = new Map<string, Promise<Endereco[]>>()

/** Erros de rede que passam sozinhos: vale tentar de novo. */
const PASSAGEIROS = new Set([
  'EBUSY', 'EMFILE', 'ENFILE', 'EAI_AGAIN', 'EAI_FAIL', 'ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED',
  'ETIMEDOUT', 'EPIPE', 'ESOCKETTIMEDOUT', 'ENETUNREACH', 'EHOSTUNREACH',
])

/** true quando o erro é de rede ou de excesso do serviço, e não uma recusa de verdade. */
export function erroPassageiro(e: unknown): boolean {
  const err = e as { code?: string; statusCode?: number; message?: string } | null
  if (!err) return false
  if (typeof err.statusCode === 'number') return err.statusCode === 429 || err.statusCode >= 500
  if (err.code && PASSAGEIROS.has(err.code)) return true
  return /socket (hang up|timeout)/i.test(err.message ?? '')
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Tenta `fn` até `vezes`, esperando um pouco mais a cada erro passageiro. */
export async function comTentativas<T>(fn: () => Promise<T>, vezes = 3, baseMs = 250): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= vezes || !erroPassageiro(e)) throw e
      await esperar(baseMs * 3 ** (i - 1) + Math.random() * baseMs)
    }
  }
}

function perguntar(host: string): Promise<Endereco[]> {
  return new Promise((ok, erro) => {
    dns.lookup(host, { all: true }, (e, lista) => (e ? erro(e) : ok(lista as Endereco[])))
  })
}

/** O endereço de um serviço, com uma pergunta só por vez e guardado por 5 minutos. */
export function enderecosDe(host: string): Promise<Endereco[]> {
  const guardado = enderecos.get(host)
  if (guardado && Date.now() - guardado.quando < VALIDADE_MS) return Promise.resolve(guardado.lista)
  const andamento = perguntando.get(host)
  if (andamento) return andamento

  const p = comTentativas(() => perguntar(host), 4, 150)
    .then((lista) => {
      enderecos.set(host, { quando: Date.now(), lista })
      return lista
    })
    // sem resposta agora, o endereço de minutos atrás ainda serve
    .catch((e) => {
      if (guardado) return guardado.lista
      throw e
    })
    .finally(() => perguntando.delete(host))
  perguntando.set(host, p)
  return p
}

type Opcoes = { family?: number; all?: boolean }
type Retorno = (err: NodeJS.ErrnoException | null, address?: string | Endereco[], family?: number) => void

/** No formato que o `net.connect` espera (com e sem `all`). */
export function procurar(host: string, opcoes: Opcoes | number | Retorno, cb?: Retorno): void {
  const retorno = (typeof opcoes === 'function' ? opcoes : cb) as Retorno
  const op: Opcoes = typeof opcoes === 'object' && opcoes ? opcoes : typeof opcoes === 'number' ? { family: opcoes } : {}
  enderecosDe(host).then((lista) => {
    const familia = op.family === 4 || op.family === 6 ? op.family : 0
    const filtrada = familia ? lista.filter((e) => e.family === familia) : lista
    if (!filtrada.length) {
      const e: NodeJS.ErrnoException = new Error(`sem endereço para ${host}`)
      e.code = 'ENOTFOUND'
      retorno(e)
      return
    }
    if (op.all) retorno(null, filtrada)
    else retorno(null, filtrada[0].address, filtrada[0].family)
  }, (e: NodeJS.ErrnoException) => retorno(e))
}

/** O agente de todos os envios de push deste servidor. */
export const agentePush = new https.Agent({
  keepAlive: true,
  maxSockets: 16,
  maxFreeSockets: 8,
  lookup: procurar as unknown as https.AgentOptions['lookup'],
})

/** Envios ao mesmo tempo nesta instância, somando Tarefix, BarberMeta e Fire. */
const LIMITE = 24
let emAndamento = 0
const fila: (() => void)[] = []

async function vez<T>(fn: () => Promise<T>): Promise<T> {
  if (emAndamento >= LIMITE) await new Promise<void>((r) => fila.push(r))
  emAndamento++
  try {
    return await fn()
  } finally {
    emAndamento--
    fila.shift()?.()
  }
}

/**
 * `sendNotification` com o agente compartilhado, limite de envios simultâneos
 * e nova tentativa em erro passageiro. As recusas de verdade (404, 410, 400,
 * 403...) voltam na primeira vez, para quem chamou decidir.
 */
export function entregarPush(inscricao: PushSubscription, carga: string, opcoes: RequestOptions): Promise<SendResult> {
  return comTentativas(() => vez(() => sendNotification(inscricao, carga, { timeout: 10_000, ...opcoes, agent: agentePush })))
}
