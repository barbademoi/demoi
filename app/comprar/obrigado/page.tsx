import Link from 'next/link'
import { headers } from 'next/headers'
import { origemPublica } from '@/lib/tarefix/extrafixCheckout'
import { confirmarPagamentoCompra, situacaoPedidoCompra, type EstadoPagamentoCompra, type PedidoCompra } from '@/lib/compra/pedido'
import { infoDaCompra, marcaDaCompra, type ProdutoCompra } from '@/lib/compra/produtos'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
import { Suporte, TelaPagoCompra } from './TelaPagoCompra'
import EventoPixel from '@/components/meta/EventoPixel'
import { dadosDaCompra, idDoEvento } from '@/lib/meta/eventos'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Pagamento', robots: { index: false, follow: false } }

type Busca = { order_nsu?: string; transaction_nsu?: string; slug?: string; receipt_url?: string; pedido?: string }

/**
 * Volta do checkout da InfinitePay (Tarefix, unidade extra, BarberMeta e Plus).
 * Confere o pagamento (a volta não é assinada), libera sozinho e mostra o
 * login (só para quem voltou com os dados da transação). Também serve
 * ?pedido=<id> (sem o login: ele foi por e-mail).
 */
export default async function ObrigadoCompra({ searchParams }: { searchParams: Busca }) {
  const h = headers()
  const origem = origemPublica(h.get('x-forwarded-host') ?? h.get('host'))
  let r: { estado: EstadoPagamentoCompra; pedido?: PedidoCompra }
  if (searchParams.order_nsu && searchParams.transaction_nsu && searchParams.slug) {
    r = await confirmarPagamentoCompra(
      { orderNsu: searchParams.order_nsu, transactionNsu: searchParams.transaction_nsu, slug: searchParams.slug, comprovante: searchParams.receipt_url ?? null },
      fetch,
      new Date(),
      origem
    )
  } else {
    r = await situacaoPedidoCompra(searchParams.pedido ?? searchParams.order_nsu ?? '')
  }
  const p = r.pedido
  const produto: ProdutoCompra = p?.produto ?? 'barbermeta'
  const marca = p?.marca ?? marcaDaCompra(produto)
  const info = infoDaCompra(produto, marca === 'extrafix' ? 'extrafix' : null)
  const caixa = 'space-y-5 rounded-3xl border border-white/12 bg-white/[0.04] p-6 sm:p-7'
  const botao = 'flex min-h-[54px] w-full items-center justify-center rounded-2xl px-5 text-base font-extrabold transition hover:brightness-105'

  return (
    <main className="min-h-dvh px-4 py-10 text-white" style={{ background: info.fundo }}>
      <div className="mx-auto flex max-w-md flex-col gap-8">
        <p className="text-center text-2xl font-bold tracking-[-0.02em]">
          {marca === 'extrafix' ? (
            <>
              e<span style={{ color: '#39FF14' }}>x</span>trafix
            </>
          ) : marca === 'tarefix' ? (
            'tarefix'
          ) : (
            <LogoBarberMeta altura={34} />
          )}
        </p>
        {r.estado === 'pago' && p?.pixel && (
          <EventoPixel evento="Purchase" dados={dadosDaCompra(p.pixel)} eventId={idDoEvento('Purchase', p.id)} umaVezSo={idDoEvento('Purchase', p.id)} />
        )}

        {r.estado === 'pago' && p ? (
          <TelaPagoCompra p={p} />
        ) : r.estado === 'desconhecido' ? (
          <section className={`${caixa} text-center`}>
            <h1 className="text-2xl font-extrabold">Não achei esse pedido</h1>
            <p className="text-white/70">Se você pagou, me chama no WhatsApp com o comprovante que eu resolvo.</p>
            <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={ZAP_SUPORTE_COMPRA} target="_blank" rel="noopener noreferrer">
              Falar no WhatsApp
            </a>
          </section>
        ) : (
          <section className={caixa}>
            <h1 className="text-2xl font-extrabold">Ainda não chegou a confirmação do pagamento</h1>
            <p className="leading-relaxed text-white/70">Se você já pagou, fica tranquilo: a confirmação chega sozinha em instantes e {produto === 'unidade' ? (p?.unidade?.tipo === 'renovar' ? 'a renovação entra na sua conta' : p?.unidade?.tipo === 'app' ? 'o app é liberado na unidade' : 'a unidade é criada na sua conta') : 'o acesso vai para o seu e-mail'}. Se ainda não pagou, é só voltar para o pagamento.</p>
            {p?.checkoutUrl && (
              <a className={botao} style={{ background: info.cor, color: info.corTexto }} href={p.checkoutUrl}>
                Voltar para o pagamento
              </a>
            )}
            {p && (
              <Link className="block text-center text-sm underline text-white/70" href={`/comprar/obrigado?pedido=${p.id}`}>
                Já paguei · atualizar
              </Link>
            )}
            <Suporte />
          </section>
        )}
      </div>
    </main>
  )
}
