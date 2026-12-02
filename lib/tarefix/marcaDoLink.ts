import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { porRequisicao } from '@/lib/tarefix/porRequisicao'

/**
 * Marca do app do colaborador: 'extrafix' quando a empresa dele usa só o
 * Extrafix (sem tarefas), senão 'tarefix'. Para o nome e o ícone no celular.
 */
export const marcaDoLink = porRequisicao(async (token: string): Promise<'tarefix' | 'extrafix'> => {
  if (!/^[a-f0-9]{32,128}$/i.test(token)) return 'tarefix'
  const db = createTarefixAdmin()
  const { data: c } = await db.from('colaboradores').select('empresa_id').eq('token_acesso', token).maybeSingle()
  if (!c) return 'tarefix'
  const { data: e } = await db.from('empresas').select('tarefix').eq('id', c.empresa_id).maybeSingle()
  return e?.tarefix === false ? 'extrafix' : 'tarefix'
})
