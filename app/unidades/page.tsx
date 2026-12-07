import { redirect } from 'next/navigation'
import { verificarAssinatura } from '@/lib/assinatura/verificar'
import { lerUnidadesBM } from '@/lib/unidadesBM/servidor'
import { PRECO_UNIDADE_BM } from '@/lib/unidadesBM/regras'
import UnidadesCliente from './UnidadesCliente'

export const metadata = { title: 'Unidades · BarberMeta' }
export const dynamic = 'force-dynamic'

/**
 * UNIDADES DO BARBERMETA · várias barbearias no mesmo login.
 *
 * Fica FORA de /dashboard de propósito: a unidade aberta que vence é mandada
 * para cá pelo layout do painel; dentro dele, seria um redirecionamento em
 * loop. Aqui o dono troca de unidade, adiciona outra (R$ 67 por ano) e renova.
 */
export default async function UnidadesPage({ searchParams }: { searchParams: { nova?: string; vencida?: string; o?: string } }) {
  const a = await verificarAssinatura()
  if (!a.userId) redirect('/login')
  if (!a.liberado) redirect('/assinatura')
  const lidas = await lerUnidadesBM(a.userId)
  if (!lidas.ok) {
    return (
      <main className="bm-theme flex min-h-screen items-center justify-center px-4 py-10">
        <div className="card w-full max-w-lg p-6 text-center">
          <h1 className="font-serif text-2xl text-text">Não consegui abrir as unidades</h1>
          <p className="mt-3 text-sm text-text-muted">{lidas.erro}</p>
          <a href="/dashboard" className="btn-primary mt-6 inline-flex">Voltar ao painel</a>
        </div>
      </main>
    )
  }
  return (
    <UnidadesCliente
      unidades={lidas.unidades}
      nova={typeof searchParams.nova === 'string' ? searchParams.nova : null}
      vencida={searchParams.vencida === '1'}
      origem={typeof searchParams.o === 'string' ? searchParams.o.slice(0, 40) : 'unidades'}
      preco={PRECO_UNIDADE_BM}
    />
  )
}
