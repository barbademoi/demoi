import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { carregarFeedbacks } from '@/lib/bm2/ferramentas'
import { exigirBaseBarbeiro } from '../base'

const DATA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'short', year: 'numeric' })

function Estrelas({ n, tamanho = 16 }: { n: number; tamanho?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} de 5 estrelas`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Icone key={i} nome="estrela" tamanho={tamanho} className={i < n ? 'fill-current text-b2-ouro' : 'text-b2-fraco'} />
      ))}
    </span>
  )
}

export default async function FeedbacksBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const d = await carregarFeedbacks(db, base)
  const maxEstrela = Math.max(1, ...d.porEstrela)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Feedbacks dos clientes" subtitulo="De quem disse que você atendeu" />
      <div className="space-y-4 px-4">
        {d.total === 0 ? (
          <section className="b2-cartao p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="estrela" tamanho={24} /></span>
            <h2 className="b2-titulo mt-3 text-[18px] font-bold">Ainda sem feedbacks</h2>
            <p className="mt-1 text-[14px] text-b2-suave">Quando um cliente avaliar o atendimento e marcar você, aparece aqui.</p>
          </section>
        ) : (
          <>
            <section className="b2-cartao b2-brilho flex items-center gap-5 p-5">
              <div className="text-center">
                <p className="b2-num text-[42px] font-extrabold leading-none">{d.media?.toLocaleString('pt-BR', { minimumFractionDigits: 1 })}</p>
                <Estrelas n={Math.round(d.media ?? 0)} tamanho={14} />
                <p className="mt-1 text-[12px] text-b2-suave">{d.total} {d.total === 1 ? 'avaliação' : 'avaliações'}</p>
              </div>
              <ul className="flex-1 space-y-1" aria-label="Avaliações por estrela">
                {[5, 4, 3, 2, 1].map((e) => (
                  <li key={e} className="flex items-center gap-2 text-[12px]">
                    <span className="b2-num w-3 text-b2-suave">{e}</span>
                    <div className="h-1.5 flex-1 rounded-full bg-b2-sup3"><div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${Math.round((d.porEstrela[e - 1] / maxEstrela) * 100)}%` }} /></div>
                    <span className="b2-num w-6 text-right text-b2-suave">{d.porEstrela[e - 1]}</span>
                  </li>
                ))}
              </ul>
            </section>
            {d.noCiclo > 0 && <p className="px-1 text-[13px] text-b2-suave">{d.noCiclo} {d.noCiclo === 1 ? 'chegou' : 'chegaram'} neste mês.</p>}

            <ul className="space-y-3">
              {d.lista.map((f) => (
                <li key={f.id} className="b2-cartao p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Estrelas n={f.estrelas} />
                    <span className="text-[12px] text-b2-suave">{DATA.format(new Date(f.criadoEm))}</span>
                  </div>
                  {f.cliente && <p className="mt-2 text-[13px] font-semibold">{f.cliente}</p>}
                  {f.comentario ? (
                    <p className="mt-1 whitespace-pre-line text-[14px] leading-relaxed">&ldquo;{f.comentario}&rdquo;</p>
                  ) : (
                    <p className="mt-1 text-[13px] italic text-b2-fraco">Sem comentário.</p>
                  )}
                  {f.brinde && (
                    <div className={`mt-3 flex items-start gap-2 rounded-xl p-3 ${f.brinde.usado ? 'bg-b2-sup2' : 'bg-b2-ouro/10 ring-1 ring-b2-ouro/30'}`}>
                      <Icone nome="presente" tamanho={18} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold">{f.brinde.nome}</p>
                        {f.brinde.codigo && <p className="text-[12px] text-b2-suave">Código <span className="font-mono tracking-wider">{f.brinde.codigo}</span></p>}
                        <p className={`mt-0.5 text-[12px] ${f.brinde.usado ? 'text-b2-suave' : 'text-b2-ouro-texto'}`}>{f.brinde.usado ? 'Já resgatado' : 'Ofereça ao cliente no próximo atendimento'}</p>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  )
}
