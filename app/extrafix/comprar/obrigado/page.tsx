import Link from 'next/link'
import { LogoExtrafix, XF } from '@/components/extrafix/Logo'
import { confirmarPagamentoExtrafix, situacaoPedidoExtrafix, type EstadoPagamento, type PedidoConfirmado } from '@/lib/tarefix/extrafixCheckout'
import { LANCAMENTO, quandoTexto } from '@/lib/tarefix/extrafixLancamento'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pagamento', robots: { index: false, follow: false } }

type Busca = { order_nsu?: string; transaction_nsu?: string; slug?: string; receipt_url?: string; capture_method?: string; pedido?: string }

const ZAP_SUPORTE = `https://wa.me/55${LANCAMENTO.suporte.replace(/\D/g, '')}?text=${encodeURIComponent('Oi, Carlos! Acabei de fazer o pedido do Extrafix.')}`

/**
 * Volta do checkout da InfinitePay (botão "Continuar" depois de pagar).
 * Confere o pagamento na InfinitePay (a volta não é assinada) e mostra o
 * próximo passo. Também serve ?pedido=<id> para quem já tinha pago.
 */
export default async function ObrigadoExtrafix({ searchParams }: { searchParams: Busca }) {
  let r: { estado: EstadoPagamento; pedido?: PedidoConfirmado }
  if (searchParams.order_nsu && searchParams.transaction_nsu && searchParams.slug) {
    r = await confirmarPagamentoExtrafix({ orderNsu: searchParams.order_nsu, transactionNsu: searchParams.transaction_nsu, slug: searchParams.slug, comprovante: searchParams.receipt_url ?? null })
  } else {
    r = await situacaoPedidoExtrafix(searchParams.pedido ?? searchParams.order_nsu ?? '')
  }
  const p = r.pedido

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <LogoExtrafix tamanho={34} />
      </div>

      {r.estado === 'pago' ? (
        <section className="space-y-5 rounded-3xl border p-6" style={{ borderColor: XF.borda, background: XF.superficie }}>
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-black text-black" style={{ background: XF.verde }} aria-hidden>
              ✓
            </span>
            <h1 className="text-3xl font-extrabold leading-tight" style={{ fontFamily: 'var(--xf-titulo), var(--xf-texto), system-ui' }}>
              Pagamento aprovado!
            </h1>
          </div>
          <p className="text-lg leading-relaxed">Agora é comigo: eu libero o seu acesso e te mando o login no WhatsApp que você deixou no pedido.</p>
          <div className="rounded-2xl p-4 text-[15px] leading-relaxed" style={{ background: XF.preto }}>
            {p?.implantacao === 'ao-vivo' || p?.implantacao === '07/12' ? (
              <p>
                <b style={{ color: XF.verde }}>Implantação ao vivo comigo:</b> {quandoTexto(LANCAMENTO.aoVivo)}, pelo Google Meet. O link chega no seu WhatsApp no domingo à noite.
              </p>
            ) : (
              <p>
                <b style={{ color: XF.verde }}>Implantação:</b> pela gravação, passo a passo. O link chega no seu WhatsApp.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 text-center">
            {p?.comprovante && (
              <a className="rounded-full border px-5 py-3 font-bold" style={{ borderColor: XF.borda }} href={p.comprovante} target="_blank" rel="noopener noreferrer">
                Ver o comprovante{p.metodo ? ` (${rotuloMetodo(p.metodo, p.parcelas)})` : ''}
              </a>
            )}
            <a className="text-sm underline" style={{ color: XF.suave }} href={ZAP_SUPORTE} target="_blank" rel="noopener noreferrer">
              Alguma dúvida? Me chama no WhatsApp {LANCAMENTO.suporte}
            </a>
          </div>
        </section>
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
            Se você já pagou, fica tranquilo: a confirmação chega sozinha em instantes e o acesso vai para o seu WhatsApp. Se ainda não pagou, é só voltar para o pagamento.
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
          <a className="block text-center text-sm underline" style={{ color: XF.suave }} href={ZAP_SUPORTE} target="_blank" rel="noopener noreferrer">
            Precisa de ajuda? WhatsApp {LANCAMENTO.suporte}
          </a>
        </section>
      )}
    </main>
  )
}
