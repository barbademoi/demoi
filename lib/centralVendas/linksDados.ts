/**
 * Demôi Fire · aba Links: leitura no banco (service role).
 * Os cliques chegam já somados por link e por dia (funções do 048).
 */

import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import type { CliqueDia, Link, TotalLink } from './links'

const PAGINA = 1000
/** "Tudo": desde antes do primeiro link. */
const DESDE_SEMPRE = new Date('2024-01-01T00:00:00-03:00')

export async function lerLinks(): Promise<Link[]> {
  const { data, error } = await createTarefixAdmin()
    .from('links')
    .select('id, codigo, nome, destino, canal, ativo, criado_em')
    .order('criado_em', { ascending: false })
    .limit(500)
  if (error) throw new Error(`links: ${error.message}`)
  return (data ?? []) as Link[]
}

async function rpcPaginado<T>(nome: string, args: Record<string, string>): Promise<T[]> {
  const db = createTarefixAdmin()
  const out: T[] = []
  for (let de = 0; de < 100_000; de += PAGINA) {
    const { data, error } = await db.rpc(nome, args).range(de, de + PAGINA - 1)
    if (error) throw new Error(`${nome}: ${error.message}`)
    const linhas = (data ?? []) as T[]
    out.push(...linhas)
    if (linhas.length < PAGINA) break
  }
  return out
}

export async function lerCliques(inicio: Date | null, fim: Date): Promise<{ totais: TotalLink[]; porDia: CliqueDia[] }> {
  const args = { desde: (inicio ?? DESDE_SEMPRE).toISOString(), ate: fim.toISOString() }
  const [totais, porDia] = await Promise.all([
    rpcPaginado<{ link_id: string; cliques: number | string; visitantes: number | string; celular: number | string }>('links_totais', args),
    rpcPaginado<{ link_id: string; dia: string; cliques: number | string; visitantes: number | string }>('links_por_dia', args),
  ])
  return {
    totais: totais.map((t) => ({ link_id: t.link_id, cliques: Number(t.cliques), visitantes: Number(t.visitantes), celular: Number(t.celular) })),
    porDia: porDia.map((c) => ({ link_id: c.link_id, dia: String(c.dia).slice(0, 10), cliques: Number(c.cliques), visitantes: Number(c.visitantes) })),
  }
}

/** Só a soma dos cliques (o período anterior, para a comparação). */
export async function somarCliques(inicio: Date, fim: Date): Promise<number> {
  const t = await rpcPaginado<{ cliques: number | string }>('links_totais', { desde: inicio.toISOString(), ate: fim.toISOString() })
  return t.reduce((s, x) => s + Number(x.cliques), 0)
}
