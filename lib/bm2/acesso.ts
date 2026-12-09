/**
 * BARBERMETA 2.0 · quem entra no 2.0.
 *
 * Duas chaves (ver supabase/migrations/202612090001_bm2.sql):
 *   - o LOGIN abre no 2.0 quando `app_metadata.bm2 === true`. Fica no token:
 *     o middleware decide para onde mandar sem ir ao banco.
 *   - a BARBEARIA tem o 2.0 ligado quando tem linha em `bm2_barbearias`. É o
 *     que abre a tela 2.0 dos barbeiros dela (/b2/[codigo]).
 *
 * O /v2 exige as duas. O login de sempre do admin não tem `bm2` e continua no
 * 1.0 sem mudança nenhuma.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** Origem gravada em `usuarios.origem` para o login extra criado pela Central. */
export const ORIGEM_ADMIN2 = 'bm2_admin2'

/** O login (do token) abre no 2.0? Pura: serve no middleware e no servidor. */
export function loginEhBm2(user: { app_metadata?: Record<string, unknown> | null } | null | undefined): boolean {
  return user?.app_metadata?.bm2 === true
}

/** A barbearia tem o 2.0 ligado? Erro de leitura conta como não. */
export async function barbeariaTemBm2(db: Db, barbeariaId: string | null | undefined): Promise<boolean> {
  if (!barbeariaId) return false
  try {
    const { data } = await db.from('bm2_barbearias').select('barbearia_id').eq('barbearia_id', barbeariaId).maybeSingle()
    return !!data
  } catch {
    return false
  }
}

/** Sugestão de e-mail do admin 2: o mesmo e-mail com "+admin2" (o Gmail entrega na mesma caixa). */
export function emailSugeridoAdmin2(emailAdmin: string | null | undefined): string {
  const e = (emailAdmin ?? '').trim().toLowerCase()
  const arroba = e.indexOf('@')
  if (arroba <= 0) return ''
  const local = e.slice(0, arroba).split('+')[0]
  return `${local}+admin2${e.slice(arroba)}`
}
