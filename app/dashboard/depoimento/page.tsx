import { redirect } from 'next/navigation'
import Sidebar from '@/components/dashboard/Sidebar'
import FormDepoimento from '@/components/depoimento/FormDepoimento'
import { createClient } from '@/lib/supabase/server'
import { dadosDoFormulario } from '@/lib/depoimentos/servidor'

export const metadata = { title: 'Depoimento premiado — BarberMeta' }
export const dynamic = 'force-dynamic'

/** Depoimento premiado dentro do BarberMeta (regras em lib/depoimentos). */
export default async function DepoimentoPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: usuario } = await (supabase as any).from('usuarios').select('barbearias(nome)').eq('id', user.id).maybeSingle()
  const dados = await dadosDoFormulario(user.id, (user.user_metadata?.nome as string | undefined) ?? null, 'barbermeta')
  return (
    <div className="bm-theme flex min-h-screen">
      <Sidebar barbeariaNome={(usuario?.barbearias?.nome as string | undefined) ?? ''} />
      <main className="min-w-0 flex-1 px-4 pb-16 pt-20 lg:pl-[calc(16rem+2rem)] lg:pr-8 lg:pt-10">
        <FormDepoimento {...dados} tema="bm" />
      </main>
    </div>
  )
}
