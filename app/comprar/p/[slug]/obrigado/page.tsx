import Link from 'next/link'
import { confirmarPagamentoAvulso, situacaoPedidoAvulso, type EstadoAvulso, type PedidoAvulso } from '@/lib/compra/avulso'
import { reais } from '@/lib/centralVendas/regras'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
import EventoPixel from '@/components/meta/EventoPixel'
import { dadosDaCompra, idDoEvento } from '@/lib/meta/eventos'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pagamento', robots: { index: false, follow: false } }

type Busca = { order_nsu?: string; transaction_nsu?: string; slug?: string; receipt_url?: string; pedido?: string }

/**
 * Volta do checkout da InfinitePay de um produto avulso. Confere o pagamento
 * (a volta não é assinada) e mostra o "pagamento aprovado" com o WhatsApp.
 * Também serve ?pedido=<id> (botão "Já paguei · atualizar").
 */
export default async function ObrigadoAvulso({ params, searchParams }: { params: { slug: string }; searchParams: Busca }) {
  let r: { estado: EstadoAvulso; pedido?: PedidoAvulso }
  if (searchParams.order_nsu && searchParams.transaction_nsu && searchParams.slug) {
    r = await confirmarPagamentoAvulso({
      orderNsu: searchParams.order_nsu,
      transactionNsu: searchParams.transaction_nsu,
      slug: searchParams.slug,
      comprovante: searchParams.receipt_url ?? null,
    })
  } else {
    r = await situacaoPedidoAvulso(searchParams.pedido ?? searchParams.order_nsu ?? '')
  }
  const p = r.pedido
  const caixa = 'space-y-5 rounded-3xl border border-white/12 bg-white/[0.04] p-6 sm:p-7'
  const botao = 'flex min-h-[54px] w-full items-center justify-center rounded-2xl px-5 text-base font-extrabold text-[#101828] transition hover:brightness-105'
  const zap = p
    ? `${ZAP_SUPORTE_COMPRA}?text=${encodeURIComponent(`Oi! Acabei de pagar: ${p.produto}. Meu nome é ${p.nome}.`)}`
    : ZAP_SUPORTE_COMPRA

  return (
    <main className="min-h-dvh px-4 py-10 text-white" style={{ background: '#07111F' }}>
      <div className="mx-auto flex max-w-md flex-col gap-8">
        <p className="flex justify-center">
          <LogoBarberMeta altura={36} />
        </p>
        {r.estado === 'pago' && p?.pixel && (
          <EventoPixel evento="Purchase" dados={dadosDaCompra(p.pixel)} eventId={idDoEvento('Purchase', p.id)} umaVezSo={idDoEvento('Purchase', p.id)} />
        )}

        {r.estado === 'pago' && p ? (
          <section className={`${caixa} text-center`}>
            <p className="text-5xl" aria-hidden>✅</p>
            <h1 className="text-2xl font-extrabold">Pagamento aprovado!</h1>
            <p className="leading-relaxed text-white/75">
              {p.nome ? `${p.nome}, ` : ''}recebi o seu pagamento de <strong className="text-white">{p.produto}</strong>
              {' '}({reais(p.valorCentavos)}{p.forma ? ` · ${p.forma}` : ''}). Agora é só me chamar no WhatsApp para combinarmos o começo.
            </p>
            <a className={botao} style={{ background: '#F4B942' }} href={zap} target="_blank" rel="noopener noreferrer">
              Chamar no WhatsApp
            </a>
          </section>
        ) : r.estado === 'desconhecido' ? (
          <section className={`${caixa} text-center`}>
            <h1 className="text-2xl font-extrabold">Não achei esse pedido</h1>
            <p className="text-white/70">Se você pagou, me chama no WhatsApp com o comprovante que eu resolvo.</p>
            <a className={botao} style={{ background: '#F4B942' }} href={ZAP_SUPORTE_COMPRA} target="_blank" rel="noopener noreferrer">
              Falar no WhatsApp
            </a>
          </section>
        ) : (
          <section className={caixa}>
            <h1 className="text-2xl font-extrabold">Ainda não chegou a confirmação do pagamento</h1>
            <p className="leading-relaxed text-white/70">
              Se você já pagou, fica tranquilo: a confirmação chega sozinha em instantes. Se ainda não pagou, é só voltar para o pagamento.
            </p>
            {p?.checkoutUrl && (
              <a className={botao} style={{ background: '#F4B942' }} href={p.checkoutUrl}>
                Voltar para o pagamento
              </a>
            )}
            {p && (
              <Link className="block text-center text-sm text-white/70 underline" href={`/comprar/p/${params.slug}/obrigado?pedido=${p.id}`}>
                Já paguei · atualizar
              </Link>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
