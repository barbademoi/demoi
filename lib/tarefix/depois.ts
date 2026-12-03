/**
 * Continua um trabalho depois de responder (o barbeiro não espera).
 * Na Vercel usa o waitUntil da requisição (o mesmo que @vercel/functions usa
 * por dentro); fora dela, só deixa a promessa rodar.
 */
type ContextoVercel = { waitUntil?: (p: Promise<unknown>) => void }

export function depois(p: Promise<unknown>): void {
  const seguro = p.catch((e) => console.error('[tarefix depois]', e))
  try {
    const ctx = (globalThis as unknown as Record<symbol, { get?: () => ContextoVercel | undefined } | undefined>)[Symbol.for('@vercel/request-context')]?.get?.()
    if (ctx?.waitUntil) ctx.waitUntil(seguro)
  } catch {
    /* sem contexto: a promessa segue sozinha */
  }
}
