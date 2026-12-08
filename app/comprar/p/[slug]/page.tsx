import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { lerProdutoAvulso } from '@/lib/compra/avulso'
import { reaisCurto } from '@/lib/centralVendas/regras'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
import FormAvulso from './FormAvulso'
import EventoPixel from '@/components/meta/EventoPixel'
import { compraDaVenda, dadosDaCompra } from '@/lib/meta/eventos'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

/**
 * /comprar/p/[slug] · página de pagamento de um produto avulso (consultoria,
 * mentoria...). O produto, o preço e a descrição vêm de /admin/vendas.
 */
export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const p = await lerProdutoAvulso(params.slug)
  if (!p) return { title: 'Pagamento', robots: { index: false, follow: false } }
  return {
    title: `${p.nome} · ${reaisCurto(p.preco_centavos)}`,
    description: p.descricao || `${p.nome}: pagamento por Pix ou cartão.`,
    robots: { index: false, follow: false },
  }
}

export default async function PaginaProdutoAvulso({ params }: { params: { slug: string } }) {
  const p = await lerProdutoAvulso(params.slug)
  if (!p) notFound()
  const preco = reaisCurto(p.preco_centavos)
  return (
    <main className="min-h-dvh px-4 py-10 text-white" style={{ background: '#07111F' }}>
      <EventoPixel evento="ViewContent" dados={dadosDaCompra(compraDaVenda({ produto: 'avulso', valor_centavos: p.preco_centavos, detalhes: { nome: p.nome, slug: p.slug } }))} />
      <div className="mx-auto flex max-w-md flex-col gap-8">
        <p className="flex justify-center">
          <LogoBarberMeta altura={36} />
        </p>
        <section className="space-y-6 rounded-3xl border border-white/12 bg-white/[0.04] p-6 sm:p-7">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em]" style={{ color: '#F4B942' }}>Pagamento</p>
            <h1 className="mt-2 text-3xl font-extrabold leading-tight tracking-[-0.02em]">{p.nome}</h1>
            {p.descricao && <p className="mt-3 leading-relaxed text-white/75">{p.descricao}</p>}
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-4xl font-extrabold tabular-nums">{preco}</p>
            <p className="mt-1 text-sm text-white/60">no Pix ou parcelado no cartão</p>
          </div>
          <FormAvulso slug={p.slug} rotuloPreco={preco} />
        </section>
        <p className="text-center text-sm text-white/60">
          Alguma dúvida antes de pagar?{' '}
          <a className="font-semibold underline" style={{ color: '#F4B942' }} href={ZAP_SUPORTE_COMPRA} target="_blank" rel="noopener noreferrer">
            Me chama no WhatsApp
          </a>
        </p>
      </div>
    </main>
  )
}
