import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { lerLoja, lerResgates, saldoDoBarbeiro } from '@/lib/bm2/fase3'
import { dataCurta } from '@/lib/bm2/formato'
import { exigirBaseBarbeiro } from '../base'
import BotaoTrocar from './BotaoTrocar'

const STATUS = { pedido: 'Aguardando o dono', entregue: 'Entregue', recusado: 'Recusado (pontos voltaram)' } as const

export default async function LojaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const [premios, saldo, resgates] = await Promise.all([
    lerLoja(db, base.barbearia.id),
    saldoDoBarbeiro(db, base.barbearia.id, base.eu.id, base.barbearia.diaFechamento),
    lerResgates(db, base.barbearia.id, { barbeiroId: base.eu.id }),
  ])
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Loja de prêmios" subtitulo={`Troque os pontos de ${base.ciclo.label}`} voltar={raiz} />
      <div className="space-y-4 px-4">
        <section className="b2-cartao b2-brilho p-5 text-center">
          <p className="text-[13px] text-b2-suave">Seus pontos para trocar</p>
          <p className="b2-num mt-1 text-[44px] font-extrabold leading-none">{saldo.saldo}</p>
          <p className="mt-2 text-[13px] text-b2-suave"><span className="b2-num">{saldo.pontos}</span> pts no ciclo · <span className="b2-num">{saldo.usados}</span> já usados</p>
        </section>

        {premios.length === 0 ? (
          <p className="b2-cartao p-4 text-[14px] text-b2-suave">A loja ainda não tem prêmios. O dono coloca no painel dele.</p>
        ) : (
          <ul className="space-y-2">
            {premios.map((p) => {
              const falta = p.pontos - saldo.saldo
              return (
                <li key={p.id} className="b2-cartao flex items-center gap-3 p-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="presente" tamanho={22} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{p.nome}</span>
                    <span className="b2-num block text-[13px] text-b2-suave">{p.pontos} pts{falta > 0 ? ` · faltam ${falta}` : ''}</span>
                  </span>
                  <BotaoTrocar codigo={base.eu.codigo} premioId={p.id} pode={falta <= 0} />
                </li>
              )
            })}
          </ul>
        )}

        {resgates.length > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-pedidos">
            <h2 id="t-pedidos" className="mb-2 text-[15px] font-bold">Seus pedidos</h2>
            <ul className="divide-y divide-b2-borda">
              {resgates.slice(0, 10).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{r.nome}</span>
                    <span className="block text-[12px] text-b2-suave">{dataCurta(r.criadoEm.slice(0, 10))} · <span className="b2-num">{r.pontos}</span> pts</span>
                  </span>
                  <span className={`shrink-0 text-[12px] font-semibold ${r.status === 'entregue' ? 'text-b2-bom-texto' : r.status === 'recusado' ? 'text-b2-fraco' : 'text-b2-ouro-texto'}`}>{STATUS[r.status]}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Os pontos valem dentro do ciclo. No ciclo novo, a contagem começa de novo.</p>
      </div>
    </main>
  )
}
