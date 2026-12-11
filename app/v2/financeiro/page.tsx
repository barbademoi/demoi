import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import ControleFinanceiro from '@/components/financeiro/ControleFinanceiro'
import { FinanceiroTrancado, TopoFinanceiro } from './Pecas'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Financeiro — BarberMeta',
}

/**
 * Controle Financeiro (módulo Plus) dentro do 2.0: o mesmo do /dashboard/financeiro,
 * com as cores do metal da barbearia. O Admin 2 abre o financeiro do titular
 * (ver financeiro_dono() no banco).
 */
export default async function FinanceiroV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/financeiro')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sb = supabase as any
  const [{ data: liberado }, { data: usuario }] = await Promise.all([
    sb.rpc('has_financeiro') as Promise<{ data: boolean | null }>,
    sb.from('usuarios').select('barbearias(nome, logo_url)').eq('id', user.id).maybeSingle() as Promise<{
      data: { barbearias: { nome: string; logo_url: string | null } | null } | null
    }>,
  ])

  if (!liberado) return <FinanceiroTrancado />

  return (
    <div className="min-w-0">
      <TopoFinanceiro />
      <div className="fin-v2 min-w-0">
        <ControleFinanceiro
          embutido
          barbeariaNome={usuario?.barbearias?.nome ?? 'Barbearia'}
          barbeariaLogo={usuario?.barbearias?.logo_url ?? null}
        />
      </div>
    </div>
  )
}
