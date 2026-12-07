import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerVendasCentral } from '@/lib/centralVendas/dados'
import type { VendaCentral } from '@/lib/centralVendas/regras'
import ListaPagina from './ListaPagina'
import type { Busca } from '../filtros'
import type { ProdutoAvulso } from '../Produtos'

export const metadata = { title: 'Vendas' }
export const dynamic = 'force-dynamic'

export default async function ListaVendasPage({ searchParams }: { searchParams?: Busca }) {
  await exigirAdminCentral()
  let todas: VendaCentral[] = []
  let erro: string | null = null
  try {
    todas = await lerVendasCentral()
  } catch (e) {
    erro = e instanceof Error ? e.message : 'Não consegui ler as vendas.'
  }
  const { data: avulsos } = await createTarefixAdmin()
    .from('produtos_avulsos')
    .select('id, slug, nome, descricao, preco_centavos, checkout, ativo')
    .order('criado_em', { ascending: true })
  return <ListaPagina todas={todas} erro={erro} listaAvulsos={(avulsos ?? []) as ProdutoAvulso[]} searchParams={searchParams} agora={new Date()} />
}
