import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { temIa } from '@/lib/bm2/ia'
import Cabecalho from '@/components/bm2/Cabecalho'
import Conversa from './Conversa'

export default async function PergunteV2({ searchParams }: { searchParams: { q?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/pergunte')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const inicial = typeof searchParams.q === 'string' ? searchParams.q.slice(0, 300) : ''
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Pergunte" subtitulo="Respostas com os números da sua barbearia" voltar="/v2" />
      <Conversa ligado={temIa()} inicial={inicial} />
    </main>
  )
}
