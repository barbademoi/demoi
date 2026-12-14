import Link from 'next/link'
import type { MesPartes } from '@/lib/bm2/partesServidor'
import { partesDaCasa, porcentagens, totalDe } from '@/lib/bm2/partesFaturamento'
import { dataCurta, nomeDoMes, primeiroNome, reais } from '@/lib/bm2/formato'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { BarraPartes, LegendaPartes, ListaPartes, partesVisiveis } from '@/components/bm2/PartesFaturamento'

const ROTULO_CURTO = { assinaturas: 'Assinatura', avulso: 'Avulso', extras: 'Extras', produtos: 'Produtos' } as const
const rotuloMes = (m: { mes: number; ano: number }) => `${nomeDoMes(m.mes)} de ${m.ano}`
export const chaveMes = (m: { mes: number; ano: number }) => `${m.ano}-${String(m.mes).padStart(2, '0')}`
const chave = chaveMes

/** A tela de quanto entrou de assinatura, avulso, extras e produtos, já com os meses carregados. */
export default function CorpoFaturamento({ meses, atual }: { meses: MesPartes[]; atual: MesPartes }) {
  const d = atual.dados
  const casa = partesDaCasa(d)
  const total = totalDe(casa.partes)
  const anteriorMes = meses.find((m) => m.ano * 12 + m.mes === atual.ano * 12 + atual.mes - 1) ?? null
  const anterior = anteriorMes ? partesDaCasa(anteriorMes.dados) : null
  const visitas = casa.visitasClube + casa.visitasAvulsas
  const pc = porcentagens(casa.partes)

  // Destaques: quem mais vende extras e produtos (pela % do que cada um faturou).
  const destaque = (parte: 'extras' | 'produtos') => {
    const lista = d.barbeiros
      .filter((x) => totalDe(x.partes) > 0 && x.partes[parte] > 0)
      .map((x) => ({ nome: x.nome, pct: porcentagens(x.partes)[parte], valor: x.partes[parte] }))
      .sort((a, b) => b.pct - a.pct || b.valor - a.valor)
    return lista[0] ?? null
  }
  const topExtras = d.extras ? destaque('extras') : null
  const topProdutos = destaque('produtos')

  return (
    <main className="b2-entra">
      <Cabecalho
        titulo="De onde vem o faturamento"
        subtitulo={`${rotuloMes(atual)}${d.inicio && d.fim ? ` · ${dataCurta(d.inicio)} a ${dataCurta(d.fim)}` : ''}`}
        voltar="/v2"
      />
      <div className="mx-auto max-w-[720px] space-y-4 px-4 pb-6">
        {meses.length > 1 && (
          <nav aria-label="Mês" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {meses.map((m) => {
              const on = chave(m) === chave(atual)
              return (
                <Link key={chave(m)} href={`/v2/faturamento?m=${chave(m)}`} aria-current={on ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ring-1 ${on ? 'b2-metal-fundo text-b2-sobre-ouro ring-transparent' : 'bg-b2-sup2 text-b2-suave ring-b2-borda'}`}>
                  <span className="first-letter:uppercase">{nomeDoMes(m.mes).slice(0, 3)}</span>{m.ano !== atual.ano ? ` ${String(m.ano).slice(2)}` : ''}
                </Link>
              )
            })}
          </nav>
        )}

        {/* ── A casa ── */}
        <section className="b2-cartao b2-brilho p-5" aria-labelledby="t-casa">
          <h2 id="t-casa" className="text-[13px] text-b2-suave">Faturamento da casa</h2>
          <p className="b2-num text-[34px] font-extrabold leading-tight">{reais(total)}</p>
          <div className="mt-3"><BarraPartes partes={casa.partes} comExtras={d.extras} alta /></div>
          <LegendaPartes partes={casa.partes} comExtras={d.extras} />
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-partes">
          <h2 id="t-partes" className="mb-3 text-[15px] font-bold">Quanto entrou de cada um</h2>
          <ListaPartes partes={casa.partes} comExtras={d.extras} comparar={anterior ? { rotulo: `Em ${nomeDoMes(anteriorMes!.mes)}`, partes: anterior.partes } : null} />
        </section>

        {visitas > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-atend">
            <h2 id="t-atend" className="text-[15px] font-bold">Atendimentos</h2>
            <p className="mt-1 text-[13px] text-b2-suave">
              Clientes do clube: <strong className="b2-num text-b2-texto">{casa.visitasClube}</strong> ({Math.round((casa.visitasClube / visitas) * 100)}%) ·
              avulsos: <strong className="b2-num text-b2-texto">{casa.visitasAvulsas}</strong> ({100 - Math.round((casa.visitasClube / visitas) * 100)}%)
            </p>
            <p className="mt-2 text-[13px] text-b2-suave">
              O clube é <strong className="text-b2-texto">{Math.round((casa.visitasClube / visitas) * 100)}% dos atendimentos</strong> e <strong className="text-b2-texto">{pc.assinaturas}% do faturamento</strong>.
              {casa.visitasClube > 0 && casa.partes.assinaturas > 0 && (
                <> Cada visita de assinante rendeu <span className="b2-num">{reais(casa.partes.assinaturas / casa.visitasClube)}</span>; cada avulso, <span className="b2-num">{reais(casa.visitasAvulsas ? (casa.partes.avulso + casa.partes.extras) / casa.visitasAvulsas : 0)}</span> em serviços.</>
              )}
            </p>
          </section>
        )}

        {(topExtras || topProdutos) && (
          <section className="b2-cartao p-4" aria-labelledby="t-dest">
            <h2 id="t-dest" className="mb-2 text-[15px] font-bold">Destaques</h2>
            <ul className="space-y-1.5 text-[14px] text-b2-suave">
              {topExtras && <li><Icone nome="foguete" tamanho={16} className="mr-1.5 inline text-b2-ouro-texto" />Quem mais vende extras: <strong className="text-b2-texto">{primeiroNome(topExtras.nome)}</strong>, {topExtras.pct}% do que fatura ({reais(topExtras.valor)}).</li>}
              {topProdutos && <li><Icone nome="loja" tamanho={16} className="mr-1.5 inline text-b2-ouro-texto" />Quem mais vende produtos: <strong className="text-b2-texto">{primeiroNome(topProdutos.nome)}</strong>, {topProdutos.pct}% do que fatura ({reais(topProdutos.valor)}).</li>}
            </ul>
          </section>
        )}

        {/* ── Por barbeiro ── */}
        <section className="b2-cartao p-4" aria-labelledby="t-barb">
          <h2 id="t-barb" className="text-[15px] font-bold">Por barbeiro</h2>
          <LegendaPartes partes={casa.partes} comExtras={d.extras} />
          <ul className="mt-3 divide-y divide-b2-borda">
            {d.barbeiros.map((x) => {
              const p = porcentagens(x.partes)
              return (
                <li key={x.barbeiro_id} className="py-3">
                  <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[14px]">
                    <span className="truncate font-semibold">{x.nome}</span>
                    <span className="b2-num shrink-0 font-semibold">{reais(totalDe(x.partes))}</span>
                  </div>
                  <BarraPartes partes={x.partes} comExtras={d.extras} />
                  <p className="b2-num mt-1 text-[12px] text-b2-fraco">
                    {partesVisiveis(d.extras).map((k) => `${k === 'avulso' && !d.extras ? 'Serviços' : ROTULO_CURTO[k]} ${p[k]}%`).join(' · ')}
                  </p>
                </li>
              )
            })}
          </ul>
        </section>

        <p className="text-center text-[12px] text-b2-fraco">
          Pelo relatório do sistema{d.quadro ? ' (quadro por profissional)' : ''}. Atualiza quando você salva o lançamento com o relatório.
          {!d.extras && ' Os extras aparecem separados com o Turbo de Vendas ligado.'}
        </p>
      </div>
    </main>
  )
}
