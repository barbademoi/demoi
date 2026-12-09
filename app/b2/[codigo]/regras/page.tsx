import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { carregarRegras } from '@/lib/bm2/ferramentas'
import { reais } from '@/lib/bm2/formato'
import { exigirBaseBarbeiro } from '../base'

const COR_FAIXA = { Bronze: 'bg-b2-bronze', Prata: 'bg-b2-prata', Ouro: 'bg-b2-ouro-faixa' } as const

export default async function RegrasBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const d = await carregarRegras(db, base)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Regras do mês" subtitulo={`${base.barbearia.nome} · ${base.ciclo.label}`} voltar={`${raiz}/mais`} />
      <div className="space-y-4 px-4">
        {d.faixas.length > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-faixas">
            <h2 id="t-faixas" className="text-[15px] font-bold">Suas faixas de meta</h2>
            <p className="mt-0.5 text-[12px] text-b2-suave">Definidas pelo dono para você neste mês.</p>
            <ul className="mt-3 space-y-2">
              {d.faixas.map((f) => (
                <li key={f.nome} className="flex items-center gap-3 rounded-xl bg-b2-sup2 px-3 py-2.5">
                  <span className={`h-3 w-3 shrink-0 rounded-full ${COR_FAIXA[f.nome]}`} aria-hidden />
                  <span className="w-14 text-[14px] font-semibold">{f.nome}</span>
                  <span className="b2-num flex-1 text-[15px] font-bold">{reais(f.alvo)}</span>
                  {f.premio && <span className="max-w-[45%] truncate text-right text-[13px] text-b2-ouro-texto" title={f.premio}>{f.premio}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {d.pontos && (
          <section className="b2-cartao p-4" aria-labelledby="t-pontos">
            <h2 id="t-pontos" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="trofeu" tamanho={18} className="text-b2-ouro-texto" />Campanha de pontos</h2>
            <p className="mt-1 text-[13px] text-b2-suave">
              {d.pontos.minimo > 0 ? `Mínimo de ${d.pontos.minimo} pontos no mês para entrar na premiação.` : 'Sem mínimo de pontos para entrar na premiação.'}
              {d.pontos.quemLancaDono ? ' Nesta campanha quem lança é o dono.' : ' Você lança os seus serviços todo dia.'}
            </p>
            {d.pontos.servicos.length > 0 && (
              <ul className="mt-3 divide-y divide-b2-borda">
                {d.pontos.servicos.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 py-2">
                    <span className="w-7 text-center text-[20px]" aria-hidden>{s.emoji}</span>
                    <span className="flex-1 text-[14px]">{s.nome}</span>
                    <span className="b2-num text-[14px] font-semibold">{s.pontos} {s.pontos === 1 ? 'pt' : 'pts'}</span>
                  </li>
                ))}
              </ul>
            )}
            {d.pontos.premios.length > 0 && (
              <div className="mt-3 rounded-xl bg-b2-ouro/10 p-3">
                <p className="text-[13px] font-semibold text-b2-ouro-texto">Premiação</p>
                <ul className="mt-1 space-y-0.5 text-[14px]">
                  {d.pontos.premios.map((p, i) => (
                    <li key={p.posicao} className="flex justify-between"><span>{i + 1}º lugar</span><span className="b2-num font-semibold">{reais(p.valor)}</span></li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <section className="b2-cartao p-4" aria-labelledby="t-gerais">
          <h2 id="t-gerais" className="text-[15px] font-bold">Regras gerais</h2>
          <ul className="mt-3 space-y-2.5">
            {d.gerais.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-[14px] leading-relaxed">
                <Icone nome="ok" tamanho={16} className="mt-1 shrink-0 text-b2-bom-texto" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </section>

        {d.combinados && (
          <section className="b2-cartao p-4" aria-labelledby="t-comb">
            <h2 id="t-comb" className="text-[15px] font-bold">Combinados da barbearia</h2>
            <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">{d.combinados}</p>
          </section>
        )}
      </div>
    </main>
  )
}
