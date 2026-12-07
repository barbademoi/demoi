import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import Produtos, { type ProdutoAvulso } from '../Produtos'
import { Titulo } from '../pecas'

export const metadata = { title: 'Produtos' }
export const dynamic = 'force-dynamic'

export default async function ProdutosPage() {
  await exigirAdminCentral()
  const { data } = await createTarefixAdmin()
    .from('produtos_avulsos')
    .select('id, slug, nome, descricao, preco_centavos, checkout, ativo')
    .order('criado_em', { ascending: true })
  return (
    <>
      <Titulo titulo="Produtos">
        <p className="text-sm text-fire-suave">Consultoria, mentoria e o que mais você vender fora dos apps. Cada um ganha a própria página de pagamento.</p>
      </Titulo>
      <Produtos produtos={(data ?? []) as ProdutoAvulso[]} />
    </>
  )
}
