/**
 * BARBERMETA 2.0 · peças de servidor usadas pelas rotas novas da fase 2.
 *
 *   - quemEhDonoBm2: a mesma trava do /v2 (login do 2.0 + barbearia com o 2.0)
 *     para as rotas de API, que não passam pelo layout.
 *   - limite e registro do uso da IA, por barbearia e por dia (horário de
 *     Brasília).
 */
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { barbeariaTemBm2, loginEhBm2 } from './acesso'
import { lerBarbeariaDoUsuario } from './dono'
import type { UsoIa } from './ia'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type BarbeariaDono = NonNullable<Awaited<ReturnType<typeof lerBarbeariaDoUsuario>>>

export type QuemEh =
  | { ok: true; userId: string; barbearia: BarbeariaDono; db: Db }
  | { ok: false; status: number; erro: string }

export async function quemEhDonoBm2(): Promise<QuemEh> {
  const db = createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { ok: false, status: 401, erro: 'Sessão expirada. Entre de novo.' }
  if (!loginEhBm2(user)) return { ok: false, status: 403, erro: 'Este login não usa o BarberMeta 2.0.' }
  const barbearia = await lerBarbeariaDoUsuario(db, user.id)
  if (!barbearia) return { ok: false, status: 403, erro: 'Conta sem barbearia.' }
  if (!(await barbeariaTemBm2(db, barbearia.id))) return { ok: false, status: 403, erro: 'O 2.0 não está ligado nesta barbearia.' }
  return { ok: true, userId: user.id, barbearia, db }
}

/**
 * Chamadas por dia, por barbearia. Dá para o uso normal (lançar 1 ou 2 vezes
 * por dia e algumas perguntas) e segura o custo da IA: no pior caso, uns
 * R$ 4 por mês por barbearia com o Haiku (uns R$ 60 se voltar para o Sonnet).
 */
export const LIMITE_DIARIO = { leitura: 10, pergunta: 10, diagnostico: 4, parte: 200, clientes: 20 } as const
type Grupo = keyof typeof LIMITE_DIARIO
/**
 * Um arquivo longo conta como UMA leitura (ler_arquivo, gravada ao preparar);
 * cada parte dele grava ler_parte, com teto próprio (uns 15 arquivos de 40
 * páginas por dia).
 */
const TIPOS: Record<Grupo, string[]> = {
  leitura: ['ler_texto', 'ler_foto', 'ler_arquivo'],
  pergunta: ['pergunta'],
  diagnostico: ['diagnostico'],
  parte: ['ler_parte'],
  clientes: ['ler_clientes'],
}

/** Início do dia de hoje em Brasília (UTC−3, sem horário de verão), em ISO UTC. */
export function inicioDoDiaBrasilia(agora = new Date()): string {
  const local = new Date(agora.getTime() - 3 * 3600_000)
  const dia = local.toISOString().slice(0, 10)
  return `${dia}T03:00:00.000Z`
}

export async function usosHoje(barbeariaId: string, grupo: Grupo): Promise<number> {
  const admin: Db = createAdminClient()
  const { count } = await admin
    .from('bm2_ia_uso')
    .select('id', { count: 'exact', head: true })
    .eq('barbearia_id', barbeariaId)
    .in('tipo', TIPOS[grupo])
    .gte('criado_em', inicioDoDiaBrasilia())
  return count ?? 0
}

export async function registrarUsoIa(opts: {
  barbeariaId: string
  usuarioId: string | null
  tipo: 'ler_texto' | 'ler_foto' | 'ler_arquivo' | 'ler_parte' | 'pergunta' | 'diagnostico' | 'ler_clientes'
  uso: UsoIa | null
  ok: boolean
}): Promise<void> {
  try {
    const admin: Db = createAdminClient()
    await admin.from('bm2_ia_uso').insert({
      barbearia_id: opts.barbeariaId,
      usuario_id: opts.usuarioId,
      tipo: opts.tipo,
      modelo: opts.uso?.modelo ?? null,
      tokens_entrada: opts.uso?.entrada ?? null,
      tokens_saida: opts.uso?.saida ?? null,
      ok: opts.ok,
    })
  } catch (e) {
    console.error('[bm2] não deu pra registrar o uso da IA:', e)
  }
}
