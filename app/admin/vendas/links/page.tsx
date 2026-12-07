import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerVendasCentral } from '@/lib/centralVendas/dados'
import { lerCliques, lerLinks, somarCliques } from '@/lib/centralVendas/linksDados'
import { resumirLinks, type ResumoLinks } from '@/lib/centralVendas/links'
import { ehPeriodo, intervaloDoPeriodo, type Periodo, type VendaCentral } from '@/lib/centralVendas/regras'
import LinksPagina from './LinksPagina'
import type { Busca } from '../filtros'

export const metadata = { title: 'Links' }
export const dynamic = 'force-dynamic'

export default async function LinksPage({ searchParams }: { searchParams?: Busca }) {
  await exigirAdminCentral()
  const agora = new Date()
  const pedido = searchParams?.p
  const periodo: Periodo = ehPeriodo(pedido) ? pedido : '30d'
  const intervalo = intervaloDoPeriodo(periodo, agora, searchParams?.de, searchParams?.ate)
  let todas: VendaCentral[] = []
  let resumo: ResumoLinks = resumirLinks([], [], [], [], intervalo, agora)
  let erro: string | null = null
  try {
    const [links, cliques, vendas, anterior] = await Promise.all([
      lerLinks(),
      lerCliques(intervalo.inicio, intervalo.fim),
      lerVendasCentral(),
      intervalo.anterior ? somarCliques(intervalo.anterior.inicio, intervalo.anterior.fim) : Promise.resolve(null),
    ])
    todas = vendas
    resumo = resumirLinks(links, cliques.totais, cliques.porDia, vendas, intervalo, agora, anterior)
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Não consegui ler os links.'
  }
  return <LinksPagina resumo={resumo} todas={todas} erro={erro} searchParams={searchParams} agora={agora} />
}
