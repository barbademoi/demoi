import { createTarefixServer } from '@/lib/tarefix/supabase/server'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { lerAgora } from '@/lib/tarefix/extrafixLancamento'

/**
 * O "agora" do lançamento do Extrafix. O ?agora= de teste só vale fora da
 * produção (preview/local) ou para o admin logado; para o público é sempre o
 * relógio de verdade. Só o servidor usa este módulo.
 */
export async function podeSimularData(): Promise<boolean> {
  if (process.env.VERCEL_ENV !== 'production') return true
  try {
    const {
      data: { user },
    } = await createTarefixServer().auth.getUser()
    return Boolean(user && (await ehAdmin(user.id)))
  } catch {
    return false
  }
}

export async function agoraDoLancamento(param: string | null | undefined): Promise<{ agora: Date; simulado: string | null }> {
  const simulada = lerAgora(param)
  if (simulada && (await podeSimularData())) return { agora: simulada, simulado: String(param) }
  return { agora: new Date(), simulado: null }
}
