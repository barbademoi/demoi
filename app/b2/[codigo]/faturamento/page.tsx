import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import CorpoFaturamentoBarbeiro, { chaveMes as chave } from './CorpoBarbeiro'
import { lerMesesPartes } from '@/lib/bm2/partesServidor'
import { exigirBaseBarbeiro } from '../base'

export const dynamic = 'force-dynamic'

/** De onde vem o faturamento do barbeiro, comparado com a equipe. Só os números dele. */
export default async function FaturamentoBarbeiroV2({ params, searchParams }: { params: { codigo: string }; searchParams: { m?: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  const meses = (await lerMesesPartes(db, base.barbearia.id).catch(() => []))
    .filter((m) => m.dados.barbeiros.some((b) => b.barbeiro_id === base.eu.id))
  const atual = meses.find((m) => chave(m) === searchParams.m) ?? meses[0] ?? null
  const eu = atual?.dados.barbeiros.find((b) => b.barbeiro_id === base.eu.id) ?? null

  if (!atual || !eu) {
    return (
      <main className="b2-entra">
        <Cabecalho titulo="De onde vem o seu faturamento" voltar={raiz} />
        <div className="px-4">
          <section className="b2-cartao p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="grafico" tamanho={24} /></span>
            <h2 className="b2-titulo mt-3 text-[18px] font-bold">Ainda sem os números</h2>
            <p className="mt-1 text-[14px] text-b2-suave">Aparece aqui quando o dono lançar o mês pelo relatório do sistema.</p>
          </section>
        </div>
      </main>
    )
  }

  return <CorpoFaturamentoBarbeiro raiz={raiz} meses={meses} atual={atual} eu={eu} euId={base.eu.id} />
}
