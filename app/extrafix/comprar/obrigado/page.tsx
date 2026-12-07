import Link from 'next/link'
import { headers } from 'next/headers'
import { LogoExtrafix, XF } from '@/components/extrafix/Logo'
import { confirmarPagamentoExtrafix, origemPublica, situacaoPedidoExtrafix, type EstadoPagamento, type PedidoConfirmado } from '@/lib/tarefix/extrafixCheckout'
import { Pago, Suporte, ZAP_SUPORTE } from './TelaPago'
import EventoPixel from '@/components/meta/EventoPixel'
import { dadosDaCompra, idDoEvento } from '@/lib/meta/eventos'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pagamento', robots: { index: false, follow: false } }

type Busca = { order_nsu?: string; transaction_nsu?: string; slug?: string; receipt_url?: string; capture_method?: string; pedido?: string }


/**
 * Volta do checkout da InfinitePay (botão "Continuar" depois de pagar).
 * Confere o pagamento na InfinitePay (a volta não é assinada), libera
 * sozinho e mostra o login (só para quem voltou com os dados da transação).
 * Também serve ?pedido=<id> (sem o login: ele foi por e-mail).
 */
export default async function ObrigadoExtrafix({ searchParams }: { searchParams: Busca }) {
  const h = headers()
  const origem = origemPublica(h.get('x-forwarded-host') ?? h.get('host'))
  let r: { estado: EstadoPagamento; pedido?: PedidoConfirmado }
  if (searchParams.order_nsu && searchParams.transaction_nsu && searchParams.slug) {
    r = await confirmarPagamentoExtrafix(
      { orderNsu: searchParams.order_nsu, transactionNsu: searchParams.transaction_nsu, slug: searchParams.slug, comprovante: searchParams.receipt_url ?? null },
      fetch,
      new Date(),
      origem
    )
  } else {
    r = await situacaoPedidoExtrafix(searchParams.pedido ?? searchParams.order_nsu ?? '')
  }
  const p = r.pedido

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <LogoExtrafix tamanho={34} />
      </div>
      {r.estado === 'pago' && p?.pixel && (
        <EventoPixel evento="Purchase" dados={dadosDaCompra(p.pixel)} eventId={idDoEvento('Purchase', p.id)} umaVezSo={idDoEvento('Purchase', p.id)} />
      )}
      {r.estado === 'pago' && p ? (
        <Pago p={p} />
      ) : r.estado === 'desconhecido' ? (
        <section className="space-y-4 rounded-3xl border p-6 text-center" style={{ borderColor: XF.borda, background: XF.superficie }}>
          <h1 className="text-2xl font-extrabold">Não achei esse pedido</h1>
          <p style={{ color: XF.suave }}>Se você pagou, me chama no WhatsApp com o comprovante que eu resolvo.</p>
          <a className="block rounded-full px-5 py-3 font-extrabold text-black" style={{ background: XF.verde }} href={ZAP_SUPORTE} target="_blank" rel="noopener noreferrer">
            Falar no WhatsApp
          </a>
          <Link className="block text-sm underline" style={{ color: XF.suave }} href="/extrafix/comprar">
            Voltar para a página do Extrafix
          </Link>
        </section>
      ) : (
        <section className="space-y-4 rounded-3xl border p-6" style={{ borderColor: XF.borda, background: XF.superficie }}>
          <h1 className="text-2xl font-extrabold">Ainda não chegou a confirmação do pagamento</h1>
          <p className="leading-relaxed" style={{ color: XF.suave }}>
            Se você já pagou, fica tranquilo: a confirmação chega sozinha em instantes e o acesso vai para o seu e-mail. Se ainda não pagou, é só voltar para o pagamento.
          </p>
          {p?.checkoutUrl && (
            <a className="block rounded-full px-5 py-3 text-center font-extrabold text-black" style={{ background: XF.verde }} href={p.checkoutUrl}>
              Voltar para o pagamento
            </a>
          )}
          {p && (
            <Link className="block text-center text-sm underline" href={`/extrafix/comprar/obrigado?pedido=${p.id}`}>
              Já paguei · atualizar
            </Link>
          )}
          <Suporte texto="Precisa de ajuda? WhatsApp" />
        </section>
      )}
    </main>
  )
}
