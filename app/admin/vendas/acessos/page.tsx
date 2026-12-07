import type { Metadata } from 'next'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerPessoas } from '@/lib/centralVendas/acessos'
import type { Pessoa } from '@/lib/centralVendas/pessoas'
import AcessosPagina, { type BuscaAcessos } from './AcessosPagina'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Acessos' }

export default async function Page({ searchParams }: { searchParams?: BuscaAcessos }) {
  const eu = await exigirAdminCentral()
  const agora = new Date()
  let pessoas: Pessoa[] = []
  let erro: string | null = null
  try {
    pessoas = await lerPessoas(agora)
  } catch (e) {
    console.error('[fire/acessos]', e)
    erro = `Não consegui ler as contas: ${(e as Error).message}`
  }
  return <AcessosPagina pessoas={pessoas} erro={erro} searchParams={searchParams} agora={agora} euId={eu.id} />
}
