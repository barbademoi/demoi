import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerCustos, lerTaxas, lerVendasCentral } from '@/lib/centralVendas/dados'
import { TAXAS_PADRAO, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import type { VendaCentral } from '@/lib/centralVendas/regras'
import CustosPagina from './CustosPagina'
import type { Busca } from '../filtros'

export const metadata = { title: 'Lucro e custos' }
export const dynamic = 'force-dynamic'

export default async function CustosPage({ searchParams }: { searchParams?: Busca }) {
  await exigirAdminCentral()
  let todas: VendaCentral[] = []
  let custos: Custo[] = []
  let taxas: Taxas = TAXAS_PADRAO
  let erro: string | null = null
  try {
    ;[todas, custos, taxas] = await Promise.all([lerVendasCentral(), lerCustos(), lerTaxas()])
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Não consegui ler os dados.'
  }
  return <CustosPagina todas={todas} custos={custos} taxas={taxas} erro={erro} searchParams={searchParams} agora={new Date()} />
}
