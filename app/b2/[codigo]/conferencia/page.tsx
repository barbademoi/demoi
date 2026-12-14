import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import { carregarConferencia, turboLigado } from '@/lib/bm2/ferramentas'
import { dataPorExtenso } from '@/lib/bm2/formato'
import { exigirBaseBarbeiro } from '../base'

export default async function ConferenciaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const [d, ligado] = await Promise.all([carregarConferencia(db, base), turboLigado(db, base.barbearia.id).catch(() => false)])
  const turbo = ligado && !base.eu.recepcao
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  const max = Math.max(1, ...d.relatorio.atividades.map((a) => a.pontosTotais))

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Conferência dos pontos" subtitulo={base.ciclo.label} voltar={`${raiz}/mais`} />
      <div className="space-y-4 px-4">
        {!d.pontos ? (
          <section className="b2-cartao p-5 text-[14px] text-b2-suave">Este mês a barbearia não usa campanha de pontos.</section>
        ) : (
          <>
            <section className="b2-cartao b2-brilho p-5">
              <p className="text-[13px] text-b2-suave">Seu total no mês</p>
              <p className="b2-num text-[38px] font-extrabold leading-tight">{d.relatorio.total} <span className="text-[16px] font-semibold text-b2-suave">pts</span></p>
              <p className="text-[13px] text-b2-suave">{d.relatorio.totalLancamentos} {d.relatorio.totalLancamentos === 1 ? 'serviço lançado' : 'serviços lançados'} · {d.dias.length} {d.dias.length === 1 ? 'dia' : 'dias'} com pontos</p>
              <p className="mt-2 text-[12px] text-b2-fraco">É a mesma conta do ranking: o total aqui bate com a sua pontuação.</p>
            </section>

            <section className="b2-cartao p-4" aria-labelledby="t-ativ">
              <h2 id="t-ativ" className="mb-3 text-[15px] font-bold">De onde vieram os pontos</h2>
              {d.relatorio.atividades.length === 0 ? (
                <p className="text-[14px] text-b2-suave">Você ainda não pontuou neste mês.</p>
              ) : (
                <ul className="space-y-3">
                  {d.relatorio.atividades.map((a) => (
                    <li key={a.servicoId}>
                      <div className="flex items-baseline gap-2">
                        <span aria-hidden>{a.emoji}</span>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{a.nome}</span>
                        <span className="b2-num text-[14px] font-bold">{a.pontosTotais} pts</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-b2-sup3"><div className="h-full rounded-full b2-enche-x" style={{ width: `${Math.round((a.pontosTotais / max) * 100)}%` }} /></div>
                      <p className="mt-0.5 text-[12px] text-b2-suave">{a.qtd} × {a.pontosUnit} {a.pontosUnit === 1 ? 'ponto' : 'pontos'}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {d.dias.length > 0 && (
              <section className="b2-cartao p-4" aria-labelledby="t-dias">
                <h2 id="t-dias" className="mb-2 text-[15px] font-bold">Dia a dia</h2>
                <ul className="divide-y divide-b2-borda">
                  {d.dias.map((x) => (
                    <li key={x.data} className="flex items-center justify-between py-2 text-[14px]">
                      <span className="first-letter:uppercase">{dataPorExtenso(x.data)}</span>
                      <span className="b2-num font-semibold">{x.pontos} pts</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {turbo
              ? <Link href={`${raiz}/vendas`} className="b2-botao-2 w-full">Ir para Vender</Link>
              : <Link href={`${raiz}/lancar`} className="b2-botao-2 w-full">Ir para Lançar</Link>}
          </>
        )}
      </div>
    </main>
  )
}
