import type { SituacaoFaixa, NomeFaixa } from '@/lib/bm2/numeros'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reaisCurto } from '@/lib/bm2/formato'

const COR_FAIXA: Record<NomeFaixa, string> = {
  bronze: 'bg-b2-bronze',
  prata: 'bg-b2-prata',
  ouro: 'bg-b2-ouro-faixa',
}

/**
 * Barra do mês com as marcas de bronze, prata e ouro. A escala vai até a
 * faixa mais alta (ou até o valor, se passou dela). Faixa batida ganha ✓.
 */
export default function BarraFaixas({ valor, situacao, mostrarValores = true }: { valor: number; situacao: SituacaoFaixa; mostrarValores?: boolean }) {
  if (!situacao.temMeta || !situacao.topo) return null
  const max = Math.max(situacao.topo.alvo, valor) || 1
  const pctValor = Math.min(100, (valor / max) * 100)
  return (
    <div>
      <div
        className="relative h-3 rounded-full bg-b2-sup3"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={Math.round(situacao.topo.alvo)}
        aria-valuenow={Math.round(valor)}
        aria-label={`Progresso até a faixa ${NOMES_FAIXA[situacao.topo.nome]}`}
      >
        <div className="absolute inset-y-0 left-0 rounded-full bg-b2-ouro-dado" style={{ width: `${pctValor}%` }} />
        {situacao.lista.map((f) => {
          const x = Math.min(100, (f.alvo / max) * 100)
          return (
            <span
              key={f.nome}
              className="absolute -top-1 h-5 w-[3px] -translate-x-1/2 rounded-full bg-b2-fundo"
              style={{ left: `${x}%` }}
              aria-hidden
            >
              <span className={`absolute inset-x-0 top-1 bottom-1 rounded-full ${COR_FAIXA[f.nome]}`} />
            </span>
          )
        })}
      </div>
      <ul className="mt-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${situacao.lista.length}, minmax(0, 1fr))` }}>
        {situacao.lista.map((f) => {
          const bateu = valor >= f.alvo
          return (
            <li key={f.nome} className={`rounded-xl px-2.5 py-2 ${bateu ? 'bg-b2-bom/15' : 'bg-b2-sup2'}`}>
              <div className={`flex items-center gap-1.5 text-[12px] font-semibold ${bateu ? 'text-b2-bom-texto' : 'text-b2-suave'}`}>
                <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${COR_FAIXA[f.nome]}`} aria-hidden />
                {NOMES_FAIXA[f.nome]}
                {bateu && <span aria-label="batida">✓</span>}
              </div>
              {mostrarValores && <div className="b2-num mt-0.5 text-[13px] font-semibold text-b2-texto">{reaisCurto(f.alvo)}</div>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
