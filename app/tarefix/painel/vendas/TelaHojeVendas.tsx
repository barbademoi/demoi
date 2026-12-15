import Link from 'next/link'
import { anoMesDe, dataPorExtenso, mesPorExtenso, somarDias } from '@/lib/tarefix/datas'
import type { VendasDia } from '@/lib/tarefix/vendasPainelRegras'
import { Avatar } from '@/components/tarefix/ui'
import { ReenviarUmaVenda } from '@/components/extrafix/ReenviarUmaVenda'
import { ExcluirVenda } from '@/components/extrafix/CorrigirVenda'
import { CabecalhoVendas, CartaoTotal, MetaMes, reais, SemPlano } from './Partes'
import { PontosCampanha } from './PontosCampanha'
import type { PontosSoCampanha } from '@/lib/bm2/turboServidor'

export const DIAS_PARA_TRAS = 60

/** Vendas › Hoje (sem banco: recebe os dados prontos). */
/** entregas: se o aviso de cada venda de hoje chegou no celular do dono (null = não dá para saber) */
export function TelaHojeVendas({ v, hoje, entregas, pontos }: { v: VendasDia; hoje: string; entregas?: Record<string, 'chegou' | 'nao' | null>; pontos?: PontosSoCampanha | null }) {
  const dia = v.dia
  const ehHoje = dia === hoje
  const anterior = somarDias(dia, -1)
  const podeVoltar = anterior >= somarDias(hoje, -DIAS_PARA_TRAS)
  const seta = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl font-bold hover:bg-tf-marca-clara'
  const mes = mesPorExtenso(anoMesDe(dia)).split(' ')[0]

  return (
    <>
      <CabecalhoVendas aba="hoje" />
      <div className="-mt-1 mb-5 flex flex-wrap items-center gap-x-1 gap-y-2 text-tf-suave">
        {podeVoltar && (
          <Link href={`/tarefix/painel/vendas?d=${anterior}`} className={`-ml-2 ${seta}`} aria-label="Ver o dia anterior">
            ‹
          </Link>
        )}
        <span className="first-letter:uppercase">{dataPorExtenso(dia)}</span>
        {!ehHoje && (
          <>
            <Link href={somarDias(dia, 1) >= hoje ? '/tarefix/painel/vendas' : `/tarefix/painel/vendas?d=${somarDias(dia, 1)}`} className={seta} aria-label="Ver o dia seguinte">
              ›
            </Link>
            <Link href="/tarefix/painel/vendas" className="ml-auto rounded-full bg-[#0E7A3B] px-3 py-1 text-sm font-bold text-white">
              Voltar para hoje
            </Link>
          </>
        )}
      </div>

      {v.barbeiros.length === 0 ? (
        <SemPlano />
      ) : (
        <div className="space-y-5">
          <CartaoTotal
            rotulo={ehHoje ? 'Vendido hoje' : 'Vendido no dia'}
            valor={v.total.cheio}
            linhas={[
              <>
                <b className="text-white">{v.total.vendas}</b> venda{v.total.vendas === 1 ? '' : 's'}
                {v.total.comissao > 0 && <> · comissão dos barbeiros {v.estimado ? '≈ ' : ''}{reais(v.total.comissao)}</>}
              </>,
              ...(v.totalMes.comissaoProdutos > 0
                ? [
                    <>
                      Comissão hoje: serviços <b className="text-white">{reais(v.total.comissaoServicos)}</b> · produtos <b className="text-white">{reais(v.total.comissaoProdutos)}</b>
                    </>,
                  ]
                : []),
              <>
                Em {mes}: <b className="text-white">{reais(v.totalMes.cheio)}</b> em {v.totalMes.vendas} venda{v.totalMes.vendas === 1 ? '' : 's'}
                {v.totalMes.comissaoProdutos > 0 && (
                  <>
                    {' '}· comissão: serviços <b className="text-white">{reais(v.totalMes.comissaoServicos)}</b> · produtos <b className="text-white">{reais(v.totalMes.comissaoProdutos)}</b>
                  </>
                )}
              </>,
            ]}
          />

          {/* Por barbeiro */}
          <section className="tf-cartao divide-y divide-tf-borda">
            <h2 className="px-5 pb-3 pt-5 text-lg font-extrabold">Quem vendeu</h2>
            {v.barbeiros.map((b) => (
              <div key={b.id} className="px-5 py-4">
                <div className="flex items-center gap-3">
                  <Avatar nome={b.nome} url={b.foto_url} tamanho={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold">{b.nome}</p>
                    <p className="text-sm text-tf-suave">
                      {b.folga && b.vendas === 0 ? (ehHoje ? 'Folga hoje' : 'Folga') : b.vendas === 0 ? 'Nenhuma venda' : `${b.vendas} venda${b.vendas === 1 ? '' : 's'}`}
                    </p>
                  </div>
                  <p className={`shrink-0 text-lg font-black ${b.cheio > 0 ? 'text-[#0E7A3B]' : 'text-tf-suave'}`}>{reais(b.cheio)}</p>
                </div>
                {b.servicos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {b.servicos.map((s) => (
                      <span key={s.titulo} className="rounded-full bg-[#0E7A3B]/10 px-2.5 py-1 text-xs font-bold text-[#0E7A3B]">
                        {s.n}× {s.titulo}
                      </span>
                    ))}
                  </div>
                )}
                <div className="mt-3">
                  <MetaMes mes={b.mes} cheioMes={b.cheioMes} />
                </div>
                <Link href={`/tarefix/painel/plano-vendas?c=${b.id}`} className="mt-2 inline-block text-xs font-bold text-tf-marca-texto underline">
                  Ver plano
                </Link>
              </div>
            ))}
          </section>

          {pontos && <PontosCampanha p={pontos} periodo={ehHoje ? 'de hoje' : 'do dia'} />}

          {/* Linha do tempo */}
          <section className="tf-cartao p-5">
            <h2 className="mb-3 text-lg font-extrabold">{ehHoje ? 'Vendas de hoje' : 'Vendas do dia'}</h2>
            {v.feed.length === 0 ? (
              <p className="text-tf-suave">{ehHoje ? 'Nenhuma venda registrada hoje ainda.' : 'Nenhuma venda registrada neste dia.'}</p>
            ) : (
              <ul className="divide-y divide-tf-borda">
                {v.feed.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 py-2.5">
                    <span className="w-12 shrink-0 text-sm font-bold tabular-nums text-tf-suave">{f.hora}</span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{f.colaborador}</b>
                      <span className="block truncate text-sm text-tf-suave">
                        {f.servico}
                        {f.assinante && <span className="ml-1.5 rounded-full bg-[#0E7A3B]/10 px-1.5 py-0.5 text-[11px] font-bold text-[#0E7A3B]">assinante</span>}
                      </span>
                    </span>
                    <span className="shrink-0 font-black text-[#0E7A3B]">{reais(f.cheio)}</span>
                    {ehHoje && entregas && <ReenviarUmaVenda id={f.id} entrega={entregas[f.id] ?? null} />}
                    <ExcluirVenda id={f.id} descricao={`${f.colaborador} · ${f.servico} · ${f.hora} · ${reais(f.cheio)}`} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <p className="text-xs text-tf-suave">
            Valor que o cliente pagou em cada venda (assinante já com o desconto do clube). A comissão é a parte do barbeiro.
            {v.estimado && ' Vendas de antes da atualização entram com o valor estimado pelo preço do catálogo.'}
          </p>
        </div>
      )}
    </>
  )
}
