import { exigirDono } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { extrafixLiberado, situacaoDoTarefix } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { RenovarTarefix } from '@/components/tarefix/RenovarTarefix'
import type { Empresa } from '@/lib/tarefix/tipos'

export const metadata = { title: 'Renovar o Tarefix' }
export const dynamic = 'force-dynamic'

/** Validade do Tarefix (anual) da conta e a renovação: sempre a da principal. */
export default async function Renovar() {
  const s = await exigirDono()
  const principal =
    s.empresa.id === s.principalId ? s.empresa : (((await createTarefixAdmin().from('empresas').select('*').eq('id', s.principalId).maybeSingle()).data as Empresa | null) ?? s.empresa)
  const hoje = hojeSP()
  return <RenovarTarefix situacao={situacaoDoTarefix(principal, hoje)} hoje={hoje} barbearia={principal.nome} extrafix={extrafixLiberado(principal, hoje)} />
}
