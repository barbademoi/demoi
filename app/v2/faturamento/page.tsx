import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerMesesPartes } from '@/lib/bm2/partesServidor'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import CorpoFaturamento, { chaveMes as chave } from './CorpoFaturamento'

export const dynamic = 'force-dynamic'

/** De onde vem o faturamento da casa: assinatura, avulso, extras e produtos. */
export default async function FaturamentoV2({ searchParams }: { searchParams: { m?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/faturamento')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const meses = await lerMesesPartes(createAdminClient(), b.id).catch(() => [])
  const atual = meses.find((m) => chave(m) === searchParams.m) ?? meses[0] ?? null

  if (!atual) {
    return (
      <main className="b2-entra">
        <Cabecalho titulo="De onde vem o faturamento" voltar="/v2" />
        <div className="space-y-3 px-4">
          <section className="b2-cartao p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="grafico" tamanho={24} /></span>
            <h2 className="b2-titulo mt-3 text-[18px] font-bold">Falta o relatório do sistema</h2>
            <p className="mt-1 text-[14px] text-b2-suave">Suba o relatório do mês em Lançar e salve. O BarberMeta separa quanto entrou de assinatura, serviço avulso, extras e produtos.</p>
          </section>
          <Link href="/v2/lancar" className="b2-botao w-full"><Icone nome="somar" tamanho={18} />Lançar pelo relatório</Link>
        </div>
      </main>
    )
  }

  return <CorpoFaturamento meses={meses} atual={atual} />
}
