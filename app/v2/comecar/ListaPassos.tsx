import Link from 'next/link'
import type { ResumoPassos } from '@/lib/bm2/passos'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import BotaoPasso from '@/components/bm2/BotaoPasso'
import HistoricoInicial, { type MesHistorico } from './HistoricoInicial'

/** A tela de Primeiros passos (separada da página para a prévia poder mostrar). */
export default function ListaPassos({ r, historico }: { r: ResumoPassos | null; historico?: MesHistorico[] }) {
  const pct = r ? Math.round((r.feitos / r.total) * 100) : 0
  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Primeiros passos" subtitulo="O que falta para o 2.0 ficar pronto" voltar="/v2" />
      <div className="space-y-4 px-4">
        <section className="b2-cartao b2-brilho overflow-hidden p-5" aria-labelledby="t-progresso">
          <h2 id="t-progresso" className="text-[13px] font-semibold text-b2-suave">Sua barbearia no 2.0</h2>
          {r ? (
            <>
              <p className="b2-num mt-1 text-[32px] font-extrabold leading-none">{r.feitos} de {r.total}</p>
              <div className="mt-3 h-2.5 rounded-full bg-b2-sup3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Passos prontos">
                <div className="h-full rounded-full bg-b2-ouro" style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
              <p className="mt-3 text-[14px] text-b2-suave">
                {r.proximo ? 'Faça na ordem: cada passo deixa o seguinte mais fácil. Leva uns 15 minutos no total.' : 'Tudo pronto. Agora é lançar todo dia e acompanhar a equipe.'}
              </p>
            </>
          ) : (
            <p className="mt-2 text-[14px] text-b2-suave">Não deu para conferir agora. Recarregue a página.</p>
          )}
        </section>

        {historico && historico.length > 0 && <HistoricoInicial meses={historico} />}

        {r && (
          <ol className="space-y-3">
            {r.passos.map((x, i) => (
              <li key={x.chave} className={`b2-cartao p-4 ${x.feito ? 'opacity-80' : ''}`}>
                <div className="flex items-start gap-3">
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[14px] font-bold ${
                      x.feito ? 'bg-b2-bom/15 text-b2-bom-texto' : r.proximo?.chave === x.chave ? 'bg-b2-ouro text-b2-sobre-ouro' : 'bg-b2-sup2 text-b2-suave'
                    }`}
                    aria-hidden
                  >
                    {x.feito ? <Icone nome="ok" tamanho={18} /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15px] font-semibold">
                      {x.titulo}
                      <span className="sr-only">{x.feito ? ' (feito)' : ' (por fazer)'}</span>
                    </h3>
                    <p className="mt-0.5 text-[13px] text-b2-suave">{x.detalhe}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Link href={x.href} className={x.feito || r.proximo?.chave !== x.chave ? 'b2-botao-2' : 'b2-botao min-h-[44px]'}>
                        {x.botao}
                        <Icone nome="seta" tamanho={16} />
                      </Link>
                      {x.manual && !x.feito && (
                        <BotaoPasso chave={x.chave as 'operacao' | 'links'} rotulo={x.chave === 'links' ? 'Já mandei' : 'Está certo'} />
                      )}
                      {x.manual && x.feito && (
                        <BotaoPasso
                          chave={x.chave as 'operacao' | 'links'}
                          valor={false}
                          rotulo="Desmarcar"
                          icone="fechar"
                          className="inline-flex min-h-[40px] items-center gap-1 px-2 text-[12px] font-semibold text-b2-fraco"
                        />
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}

        <section className="b2-cartao flex items-center gap-3 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="ajuda" tamanho={22} /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Ficou alguma dúvida?</p>
            <p className="text-[13px] text-b2-suave">O guia explica cada tela do 2.0, com o que fazer em cada uma.</p>
          </div>
          <Link href="/v2/como-usar" className="b2-botao-2 shrink-0">Como usar</Link>
        </section>

        {r?.oculto && r.proximo && (
          <div className="flex justify-center">
            <BotaoPasso chave="oculto" valor={false} rotulo="Mostrar este cartão no Hoje de novo" className="b2-botao-2" />
          </div>
        )}
      </div>
    </main>
  )
}
