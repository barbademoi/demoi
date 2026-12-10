import Link from 'next/link'
import { abertosSemPagar, pagosAMenos, reembolsosEntre, type LinhaPagamento } from '@/lib/centralVendas/pagamentos'
import { intervaloDoPeriodo, reaisCurto, type VendaCentral } from '@/lib/centralVendas/regras'
import type { Venda } from '@/lib/tarefixModulo/vendas'
import AdminVendasClient from '../../tarefix/AdminVendasClient'
import { Cartao, Titulo } from '../pecas'
import Abertos from './Abertos'
import { ComprasExtrafix, type CompraTela } from './ComprasExtrafix'
import { trocarBaseFire } from '@/lib/centralVendas/rota'

const dataBR = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(iso))

type ConfigExtrafix = { video: string; pix_chave: string; pix_nome: string; pix_cidade: string; link_cartao: string; infinitepay_tag: string }

function Secao({ id, titulo, texto, children }: { id?: string; titulo: string; texto?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mb-8 scroll-mt-24">
      <h2 className="text-lg font-bold text-fire-texto">{titulo}</h2>
      {texto && <p className="mb-3 mt-0.5 text-sm text-fire-suave">{texto}</p>}
      {children}
    </section>
  )
}

/** A aba Pagamentos: o que precisa de você no dinheiro (aprovar, recuperar, conferir). */
export default function PagamentosPagina({ todas, central, tela, config, erroCheckout, vendasSite, agora }: {
  todas: LinhaPagamento[]
  central: VendaCentral[]
  tela: CompraTela[]
  config: ConfigExtrafix
  erroCheckout: { texto: string; em: string } | null
  vendasSite: Venda[]
  agora: Date
}) {
  const abertos = abertosSemPagar(todas, agora)
  const aMenos = pagosAMenos(todas)
  const mes = intervaloDoPeriodo('mes', agora)
  const reembolsos = reembolsosEntre(central, mes.inicio as Date, mes.fim)
  const esperando = todas.filter((v) => v.status === 'pendente' && !v.simulado && (v.pago_em || v.forma_pagamento !== 'checkout')).length
  return (
    <>
      <Titulo titulo="Pagamentos">
        <p className="text-sm text-fire-suave">Quem paga no checkout é liberado sozinho. Aqui fica o que precisa de você.</p>
      </Titulo>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cartao rotulo="Esperando você" valor={esperando} href="#vendas">
          <p className="mt-1 text-xs text-fire-suave">{esperando ? 'Pix manual ou pago sem liberar' : 'nada para aprovar'}</p>
        </Cartao>
        <Cartao rotulo="Abertos sem pagar" valor={abertos.length} href="#abertos">
          <p className="mt-1 text-xs text-fire-suave">{reaisCurto(abertos.reduce((s, a) => s + a.valorCentavos, 0))} para recuperar (30 dias)</p>
        </Cartao>
        <Cartao rotulo="Pagos a menos" valor={aMenos.length} href="#a-menos">
          <p className="mt-1 text-xs text-fire-suave">{aMenos.length ? `faltam ${reaisCurto(aMenos.reduce((s, a) => s + a.faltaCentavos, 0))}` : 'tudo certo'}</p>
        </Cartao>
        <Cartao rotulo="Reembolsos no mês" valor={reembolsos.length} href="#reembolsos">
          <p className="mt-1 text-xs text-fire-suave">{reaisCurto(reembolsos.reduce((s, r) => s + r.valorCentavos, 0))}</p>
        </Cartao>
      </div>

      <Secao id="abertos" titulo="Abertos sem pagar" texto="Abriram o checkout e não pagaram. O WhatsApp já vai com a mensagem e o link para finalizar.">
        <Abertos lista={abertos} />
      </Secao>

      <Secao id="a-menos" titulo="Pagos a menos" texto="A InfinitePay confirmou um valor menor que o do pedido.">
        {aMenos.length === 0 ? (
          <p className="fire-painel p-5 text-sm text-fire-suave">Nenhum pagamento abaixo do valor do pedido.</p>
        ) : (
          <ul className="fire-painel divide-y divide-fire-borda">
            {aMenos.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold text-fire-texto">{v.nome}</span>
                  <span className="block text-xs text-fire-suave">
                    {v.produto} · pago em {dataBR(v.pagoEm)} · {v.status === 'liberada' ? 'acesso liberado' : v.status}
                  </span>
                </span>
                <span className="text-right text-xs text-fire-suave">
                  pedido {reaisCurto(v.pedidoCentavos)} · pago <b className="text-fire-texto">{reaisCurto(v.pagoCentavos)}</b>
                  <span className="block font-semibold text-fire-vermelho">faltam {reaisCurto(v.faltaCentavos)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <Secao id="reembolsos" titulo="Reembolsos no mês" texto="Checkout próprio e Hotmart. Cancelar o acesso não devolve o dinheiro: a devolução é na InfinitePay (ou no banco, no Pix manual).">
        {reembolsos.length === 0 ? (
          <p className="fire-painel p-5 text-sm text-fire-suave">Nenhum reembolso este mês.</p>
        ) : (
          <ul className="fire-painel divide-y divide-fire-borda">
            {reembolsos.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-fire-texto">{r.cliente || r.email || 'Sem nome'}</span>
                  <span className="text-fire-suave"> · {r.produto} · {dataBR(r.data)}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-fire-vermelho">−{reaisCurto(r.valorCentavos)}</span>
              </li>
            ))}
          </ul>
        )}
      </Secao>

      <div className="mb-8">
        <ComprasExtrafix compras={tela} config={config} erroCheckout={erroCheckout} />
      </div>

      <AdminVendasClient inicial={vendasSite} />

      <p className="mt-8 text-xs text-fire-suave">
        Pedidos antigos por Pix (clientes do BarberMeta) e Brindoleta: <Link href={trocarBaseFire('/admin/tarefix')} className="underline hover:text-fire-texto">Pagamentos do Tarefix</Link> · <Link href="/admin/brindoleta" className="underline hover:text-fire-texto">Brindoleta</Link>
      </p>
    </>
  )
}
