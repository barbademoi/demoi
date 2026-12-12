import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { telaDoTurbo } from '@/lib/bm2/turboServidor'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'
import VistaTurbo from './VistaTurbo'

export const dynamic = 'force-dynamic'
export const metadata = { title: `Pontos · ${NOME_TURBO}` }

/**
 * TURBO DE VENDAS · PONTOS: as vendas de extras viram pontos na campanha.
 * Aqui o dono liga o Turbo e vê (ou troca) em que serviço cada extra pontua.
 */
export default async function PontosDoTurbo() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/extrafix/turbo')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/v2')
  const hojeIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' })
  return <VistaTurbo t={await telaDoTurbo(b.id, hojeIso)} />
}
