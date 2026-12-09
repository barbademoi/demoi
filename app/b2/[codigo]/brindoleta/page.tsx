import Cabecalho from '@/components/bm2/Cabecalho'
import { carregarBrindoleta } from '@/lib/bm2/ferramentas'
import { mensagemMotivacional } from '@/lib/brindoleta/motivacao'
import { taxaConversao } from '@/lib/brindoleta/resumoBarbeiro'
import { dataCurta, reais } from '@/lib/bm2/formato'
import { exigirBaseBarbeiro } from '../base'

export default async function BrindoletaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const r = await carregarBrindoleta(db, base)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  const msg = r ? mensagemMotivacional(r) : null
  const taxa = r ? taxaConversao(r) : null

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Sua Brindoleta" subtitulo={r ? `De ${dataCurta(r.cicloInicio)} a ${dataCurta(r.cicloFim)}` : base.barbearia.nome} voltar={`${raiz}/mais`} />
      <div className="space-y-4 px-4">
        {!r ? (
          <section className="b2-cartao p-5 text-[14px] text-b2-suave">A barbearia não usa a Brindoleta.</section>
        ) : (
          <>
            {msg && (
              <section className="b2-cartao b2-brilho p-5">
                <p className="b2-titulo text-[17px] font-bold">{msg.titulo}</p>
                <p className="mt-1 text-[14px] text-b2-suave">{msg.texto}</p>
              </section>
            )}
            <div className="grid grid-cols-2 gap-3">
              <section className="b2-cartao p-4">
                <p className="b2-num text-[30px] font-extrabold">{r.giros}</p>
                <p className="text-[13px] text-b2-suave">{r.giros === 1 ? 'giro na roleta' : 'giros na roleta'}</p>
              </section>
              <section className="b2-cartao p-4">
                <p className="b2-num text-[30px] font-extrabold">{r.resgates}</p>
                <p className="text-[13px] text-b2-suave">{r.resgates === 1 ? 'oferta resgatada' : 'ofertas resgatadas'}</p>
              </section>
            </div>
            {r.valorConfirmadoCents > 0 && (
              <section className="b2-cartao p-4">
                <p className="b2-num text-[26px] font-extrabold">{reais(r.valorConfirmadoCents / 100)}</p>
                <p className="text-[13px] text-b2-suave">em vendas confirmadas pela roleta</p>
              </section>
            )}
            {r.giros > 0 && (
              <section className="b2-cartao p-4 text-[14px]">
                <p>
                  {r.resgates === 0
                    ? `${r.giros} ${r.giros === 1 ? 'cliente girou' : 'clientes giraram'} e ninguém resgatou ainda.`
                    : `A cada 10 giros, ${((taxa ?? 0) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} viraram resgate.`}
                </p>
                {(r.pendentes > 0 || r.confirmadas > 0) && (
                  <p className="mt-2 text-[13px] text-b2-suave">
                    {r.confirmadas} {r.confirmadas === 1 ? 'confirmado' : 'confirmados'} pelo dono
                    {r.pendentes > 0 && `, ${r.pendentes} aguardando conferência`}
                    {r.recusadas > 0 && `, ${r.recusadas} não ${r.recusadas === 1 ? 'confirmado' : 'confirmados'}`}.
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  )
}
