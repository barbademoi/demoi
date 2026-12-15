/**
 * `fetch` do servidor com limite de pedidos ao mesmo tempo.
 *
 * A função da Vercel tem um teto de conexões abertas por instância (~1024) e,
 * com várias execuções na mesma instância, o teto é dividido entre elas. A
 * rodada dos lembretes do Tarefix roda 6 barbearias × 5 partes × várias
 * consultas ao mesmo tempo, e cada consulta pendente segura uma conexão ao
 * Supabase. Na virada da hora isso estourava o teto ("EMFILE"): caíam
 * consultas e avisos.
 *
 * Com o limite, o excesso espera a vez (milissegundos) em vez de abrir mais
 * conexões. Leitura (GET/HEAD) que falha por erro de rede tenta de novo;
 * gravação não, para nunca gravar duas vezes.
 */

const LIMITE = 40
let ativos = 0
const fila: (() => void)[] = []

async function vez<T>(fn: () => Promise<T>): Promise<T> {
  if (ativos >= LIMITE) await new Promise<void>((r) => fila.push(r))
  ativos++
  try {
    return await fn()
  } finally {
    ativos--
    fila.shift()?.()
  }
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

function metodoDe(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase()
  if (typeof Request !== 'undefined' && input instanceof Request) return input.method.toUpperCase()
  return 'GET'
}

export const fetchLimitado: typeof fetch = async (input, init) => {
  const metodo = metodoDe(input, init)
  const podeRepetir = metodo === 'GET' || metodo === 'HEAD'
  for (let i = 1; ; i++) {
    try {
      return await vez(() => fetch(input, init))
    } catch (e) {
      // `fetch failed` (rede, conexões esgotadas) chega como TypeError; abortado não repete
      if (!podeRepetir || i >= 3 || !(e instanceof TypeError)) throw e
      await esperar(200 * i + Math.random() * 100)
    }
  }
}
