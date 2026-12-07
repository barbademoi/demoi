import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerCustos, lerTaxas, lerVendasCentral } from '@/lib/centralVendas/dados'
import { TAXAS_PADRAO, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import type { VendaCentral } from '@/lib/centralVendas/regras'
import VisaoGeral from './VisaoGeral'
import AtualizarSozinho from './AtualizarSozinho'
import type { Busca } from './filtros'
import type { ProdutoAvulso } from './Produtos'

export const metadata = { title: 'Visão geral' }
export const dynamic = 'force-dynamic'

/**
 * DEMÔI FIRE · Visão geral (/admin/vendas). Lucro líquido, faturamento,
 * gráfico, por produto/canal e as últimas vendas ao vivo. Regras em
 * lib/centralVendas (regras.ts e lucro.ts).
 */
export default async function VisaoGeralPage({ searchParams }: { searchParams?: Busca }) {
  await exigirAdminCentral()
  let todas: VendaCentral[] = []
  let custos: Custo[] = []
  let taxas: Taxas = TAXAS_PADRAO
  let erro: string | null = null
  try {
    ;[todas, custos, taxas] = await Promise.all([lerVendasCentral(), lerCustos(), lerTaxas()])
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Não consegui ler as vendas.'
  }
  const { data: avulsos } = await createTarefixAdmin()
    .from('produtos_avulsos')
    .select('id, slug, nome, descricao, preco_centavos, checkout, ativo')
    .order('criado_em', { ascending: true })

  return (
    <>
      <AtualizarSozinho />
      <VisaoGeral todas={todas} taxas={taxas} custos={custos} erro={erro} listaAvulsos={(avulsos ?? []) as ProdutoAvulso[]} searchParams={searchParams} agora={new Date()} />
    </>
  )
}
