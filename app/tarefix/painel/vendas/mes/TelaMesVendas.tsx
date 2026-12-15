import Link from 'next/link'
import { anoMesDe, fimDoMes, mesAnterior, mesPorExtenso } from '@/lib/tarefix/datas'
import type { VendasMes } from '@/lib/tarefix/vendasPainelRegras'
import { Avatar } from '@/components/tarefix/ui'
import { CabecalhoVendas, CartaoTotal, MetaMes, reais, SemPlano, ServicosMes } from '../Partes'
import { Fechamento } from './Fechamento'
import { PontosCampanha } from '../PontosCampanha'
import type { PontosSoCampanha } from '@/lib/bm2/turboServidor'

const MEDALHA = ['🥇', '🥈', '🥉']

/** Vendas › Mês (sem banco: recebe os dados prontos). */
export function TelaMesVendas({ v, hoje, anterior, proximo, pontos }: { v: VendasMes; hoje: string; anterior?: string; proximo?: string; pontos?: PontosSoCampanha | null }) {
  const anoMes = v.anoMes
  const atual = anoMes === anoMesDe(hoje)
  const seta = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl font-bold hover:bg-tf-marca-clara'

  return (
    <>
      <CabecalhoVendas aba="mes" />
      <div className="-mt-1 mb-5 flex items-center gap-1 text-tf-suave">
        {anterior ? (
          <Link href={`/tarefix/painel/vendas/mes?m=${anterior}`} className={`-ml-2 ${seta}`} aria-label="Mês anterior">
            ‹
          </Link>
        ) : null}
        <span className="font-bold first-letter:uppercase">{mesPorExtenso(anoMes)}</span>
        {proximo ? (
          <Link href={proximo === anoMesDe(hoje) ? '/tarefix/painel/vendas/mes' : `/tarefix/painel/vendas/mes?m=${proximo}`} className={seta} aria-label="Próximo mês">
            ›
          </Link>
        ) : null}
      </div>

      {v.barbeiros.length === 0 ? (
        <SemPlano />
      ) : (
        <div className="space-y-5">
          <CartaoTotal
            rotulo={atual ? 'Extras vendidos no mês' : `Extras vendidos em ${mesPorExtenso(anoMes).split(' ')[0]}`}
            valor={v.total.cheio}
            linhas={[
              <>
                <b className="text-white">{v.total.vendas}</b> venda{v.total.vendas === 1 ? '' : 's'}
                {v.total.comissao > 0 && <> · comissão dos barbeiros {v.estimado ? '≈ ' : ''}{reais(v.total.comissao)}</>}
              </>,
            ]}
          />
          <Fechamento
            anoMes={anoMes}
            barbeiros={v.barbeiros.map((b) => ({ id: b.id, nome: b.nome, extrato: b.extrato, bonus: b.bonus, itens: atual || anoMes === mesAnterior(anoMesDe(hoje)) ? b.itens : [] }))}
            ate={atual ? hoje : undefined}
            ultimoDia={atual ? hoje : fimDoMes(anoMes)}
          />
          {pontos && <PontosCampanha p={pontos} periodo={`de ${mesPorExtenso(anoMes).split(' ')[0]}`} />}
          {v.barbeiros.map((b, i) => (
            <section key={b.id} className="tf-cartao p-5">
              <div className="flex items-center gap-3">
                <Avatar nome={b.nome} url={b.foto_url} tamanho={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">
                    {b.vendas > 0 && i < 3 ? `${MEDALHA[i]} ` : ''}
                    {b.nome}
                  </p>
                  <p className="text-sm text-tf-suave">
                    {b.vendas} venda{b.vendas === 1 ? '' : 's'}
                    {b.comissao > 0 && ` · comissão ${v.estimado ? '≈ ' : ''}${reais(b.comissao)}`}
                  </p>
                </div>
                <p className={`shrink-0 text-lg font-black ${b.cheio > 0 ? 'text-[#0E7A3B]' : 'text-tf-suave'}`}>{reais(b.cheio)}</p>
              </div>
              <div className="mt-3">
                <MetaMes mes={b.mes} cheioMes={b.cheio} semValor />
              </div>
              <ServicosMes servicos={b.servicos} atual={atual} />
              <Link href={`/tarefix/painel/plano-vendas?c=${b.id}`} className="mt-3 inline-block text-xs font-bold text-tf-marca-texto underline">
                Ver / editar plano
              </Link>
            </section>
          ))}
          <p className="text-xs text-tf-suave">
            Valor que o cliente pagou em cada venda (assinante já com o desconto do clube). A comissão é a parte do barbeiro.
            {v.estimado && ' Vendas de antes da atualização entram com o valor estimado pelo preço do catálogo.'}
          </p>
        </div>
      )}
    </>
  )
}
