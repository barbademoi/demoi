import Link from 'next/link'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { MetaSugerida as Sugestao } from '@/lib/bm2/fase3Regras'

export interface SugestaoMetas {
  mes: number
  ano: number
  casa: Sugestao | null
  equipe: { id: string; nome: string; s: Sugestao | null }[]
}

/** "Meta sugerida para o mês que vem": bronze = média recente, prata +10%, ouro +20%. */
export default function MetaSugerida({ x, rotulo }: { x: SugestaoMetas; rotulo: string }) {
  const algum = x.casa || x.equipe.some((e) => e.s)
  if (!algum) return null
  const usouAno = x.casa?.usouAnoPassado || x.equipe.some((e) => e.s?.usouAnoPassado)
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-sugerida">
      <h2 id="t-sugerida" className="b2-titulo text-[17px] font-bold">Sugestão para {nomeMes(x.mes)}</h2>
      <p className="mb-3 mt-0.5 text-[13px] text-b2-suave">
        Bronze = média dos últimos meses com a previsão deste. Prata +10%, ouro +20%.{usouAno ? ` ${capitalizar(nomeMes(x.mes))} do ano passado foi mais forte, então a base subiu um pouco.` : ''} Por {rotulo}.
      </p>
      {x.casa && (
        <div className="mb-3 rounded-xl bg-b2-ouro/10 p-3">
          <p className="text-[13px] font-semibold">A casa</p>
          <Faixas s={x.casa} />
        </div>
      )}
      <ul className="divide-y divide-b2-borda">
        {x.equipe.filter((e) => e.s).map((e) => (
          <li key={e.id} className="py-2.5">
            <p className="text-[14px] font-semibold">{primeiroNome(e.nome)}</p>
            <Faixas s={e.s!} />
          </li>
        ))}
      </ul>
      <Link href={`/v2/metas/editar?mes=${x.mes}&ano=${x.ano}&usar=sugestao`} className="b2-botao-2 mt-3 w-full">Colocar as metas de {nomeMes(x.mes)}</Link>
      <p className="mt-2 text-[11px] text-b2-fraco">É só uma sugestão: o editor abre preenchido e você ajusta antes de salvar.</p>
    </section>
  )
}

function Faixas({ s }: { s: Sugestao }) {
  return (
    <div className="mt-1 grid grid-cols-3 gap-1.5">
      {([['Bronze', s.bronze, 'bg-b2-bronze'], ['Prata', s.prata, 'bg-b2-prata'], ['Ouro', s.ouro, 'bg-b2-ouro-faixa']] as const).map(([n, v, c]) => (
        <span key={n} className="flex items-center gap-1.5 rounded-lg bg-b2-sup2 px-2 py-1.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${c}`} aria-hidden />
          <span className="b2-num truncate text-[13px] font-semibold" title={n}>{reais(v)}</span>
        </span>
      ))}
    </div>
  )
}

function capitalizar(x: string) {
  return x.charAt(0).toUpperCase() + x.slice(1)
}
