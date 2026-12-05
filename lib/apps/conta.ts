import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { porRequisicao } from '@/lib/tarefix/porRequisicao'
import { appsDasFontes, type AppsDaConta } from './regras'

/**
 * O que a conta tem (BarberMeta, Tarefix, Extrafix), pelo login.
 * Só servidor: lê com a chave de serviço, sempre pelo id da sessão.
 */
async function appsDaContaSemCache(userId: string, agora: Date = new Date()): Promise<AppsDaConta> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bm = createAdminClient() as any
  const tf = createTarefixAdmin()
  const [u, d] = await Promise.all([
    bm.from('usuarios').select('barbearia_id, tipo_acesso, status_assinatura, valido_ate').eq('id', userId).maybeSingle(),
    tf.from('donos').select('empresa_id').eq('id', userId).maybeSingle(),
  ])
  const [emp, lic] = await Promise.all([
    d.data ? tf.from('empresas').select('ativo, tarefix, extrafix, extrafix_ate').eq('id', d.data.empresa_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    u.data?.barbearia_id ? bm.from('tarefix_licencas').select('status').eq('barbearia_id', u.data.barbearia_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ])
  return appsDasFontes(
    {
      usuario: u.data ?? null,
      erroUsuario: Boolean(u.error),
      temDono: Boolean(d.data),
      empresa: emp.data ?? null,
      erroTarefix: Boolean(d.error || emp.error),
      licencaTarefix: (lic.data?.status as string | undefined) ?? null,
    },
    agora
  )
}

/** Memorizada por requisição: o menu, o popup e o card não repetem as consultas. */
export const appsDaConta = porRequisicao(appsDaContaSemCache)
