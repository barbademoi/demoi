import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono, lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { montarSugestoesMetas, proximoCiclo } from '@/lib/bm2/sugestaoMetas'
import TelaMetas from './TelaMetas'

export default async function MetasV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/metas')
  const [p, b] = await Promise.all([carregarPainelDono(supabase, user.id), lerBarbeariaDoUsuario(supabase, user.id)])
  if (!p || !b) redirect('/dashboard?v1=1')

  // Meta sugerida para o próximo ciclo.
  const [sugestao] = await montarSugestoesMetas(p, b.id, [proximoCiclo(p.ciclo.mes, p.ciclo.ano)])
  return <TelaMetas p={p} sugestao={sugestao} />
}
