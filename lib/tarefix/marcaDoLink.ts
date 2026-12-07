import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { porRequisicao } from '@/lib/tarefix/porRequisicao'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'

type Db = ReturnType<typeof createTarefixAdmin>

/**
 * Marca do app do colaborador (nome, ícone e logo no celular dele):
 * - 'extrafix': a empresa usa só o Extrafix, ou ele só vende (tem plano de
 *   vendas e nenhuma tarefa nos últimos 31 dias);
 * - 'tarefix': quem tem tarefas (as vendas dele seguem com o ícone do Extrafix).
 */
export async function marcaDoColaborador(
  c: { id: string; eh_dono?: boolean | null },
  empresa: { tarefix?: boolean | null; tarefix_ate?: string | null; extrafix?: boolean | null; extrafix_ate?: string | null },
  db: Db = createTarefixAdmin(),
  hoje: string = hojeSP()
): Promise<'tarefix' | 'extrafix'> {
  if (!tarefixLiberado(empresa, hoje)) return 'extrafix'
  if (c.eh_dono || !extrafixLiberado(empresa, hoje)) return 'tarefix'
  const [{ count: itens }, { count: tarefas }] = await Promise.all([
    db.from('plano_vendas_itens').select('*', { count: 'exact', head: true }).eq('colaborador_id', c.id).eq('ativo', true),
    db.from('tarefas_dia').select('*', { count: 'exact', head: true }).eq('colaborador_id', c.id).gte('data', somarDias(hoje, -31)),
  ])
  return (itens ?? 0) > 0 && (tarefas ?? 0) === 0 ? 'extrafix' : 'tarefix'
}

export const marcaDoLink = porRequisicao(async (token: string): Promise<'tarefix' | 'extrafix'> => {
  if (!/^[a-f0-9]{32,128}$/i.test(token)) return 'tarefix'
  const db = createTarefixAdmin()
  const { data: c } = await db.from('colaboradores').select('id, empresa_id, eh_dono').eq('token_acesso', token).maybeSingle()
  if (!c) return 'tarefix'
  const { data: e } = await db.from('empresas').select('tarefix, tarefix_ate, extrafix, extrafix_ate').eq('id', c.empresa_id).maybeSingle()
  return e ? marcaDoColaborador(c, e, db) : 'tarefix'
})
