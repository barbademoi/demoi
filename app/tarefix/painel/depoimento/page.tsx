import FormDepoimento from '@/components/depoimento/FormDepoimento'
import { createClient } from '@/lib/supabase/server'
import { exigirDono } from '@/lib/tarefix/dono'
import { marcaDoPainel } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { dadosDoFormulario } from '@/lib/depoimentos/servidor'

export const metadata = { title: 'Depoimento premiado' }
export const dynamic = 'force-dynamic'

/** Depoimento premiado dentro do Tarefix e do Extrafix (regras em lib/depoimentos). */
export default async function DepoimentoPainel() {
  const { userId, empresa } = await exigirDono()
  const { data: { user } } = await createClient().auth.getUser()
  const onde = marcaDoPainel(empresa, hojeSP())
  const dados = await dadosDoFormulario(userId, (user?.user_metadata?.nome as string | undefined) ?? null, onde)
  return <FormDepoimento {...dados} tema="tf" />
}
