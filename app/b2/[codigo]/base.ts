import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarBaseBarbeiro, type BaseBarbeiro } from '@/lib/bm2/ferramentas'

/** Base de toda tela de ferramenta do barbeiro: link válido e barbearia com o 2.0. */
export async function exigirBaseBarbeiro(codigo: string, caminhoV1 = ''): Promise<{ db: ReturnType<typeof createAdminClient>; base: BaseBarbeiro }> {
  const db = createAdminClient()
  const r = await carregarBaseBarbeiro(db, codigo)
  if (r.tipo === 'nao_existe') notFound()
  if (r.tipo === 'sem_bm2') redirect(`/b/${encodeURIComponent(r.codigo)}${caminhoV1}`)
  return { db, base: r.base }
}
