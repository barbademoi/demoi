import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { emailEhAdminCortesia } from '@/lib/admin/cortesia'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { lerVendasCentral } from '@/lib/centralVendas/dados'
import type { VendaCentral } from '@/lib/centralVendas/regras'
import Painel, { type Busca } from './Painel'
import type { ProdutoAvulso } from './Produtos'

export const metadata = { title: 'Admin — Minhas vendas' }
export const dynamic = 'force-dynamic'

/**
 * CENTRAL DE VENDAS (/admin/vendas) · só o admin.
 * Tudo o que foi vendido: checkout próprio, Hotmart e o registrado à mão,
 * com filtro por período, produto e canal. Regras em lib/centralVendas.
 */
export default async function MinhasVendasPage({ searchParams }: { searchParams?: Busca }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!emailEhAdminCortesia(user.email)) redirect('/dashboard')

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

  return <Painel todas={todas} erro={erro} listaAvulsos={(avulsos ?? []) as ProdutoAvulso[]} searchParams={searchParams} agora={new Date()} />
}
