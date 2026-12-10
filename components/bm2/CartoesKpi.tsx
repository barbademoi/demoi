/**
 * Cartões pequenos de número (estilo painel de carro): rótulo, valor e, quando
 * houver, um mini gráfico dos dias do mês no metal escolhido.
 */

export interface Kpi {
  id: string
  rotulo: string
  valor: string
  detalhe?: string
  /** Valores por dia para o mini gráfico (opcional). */
  serie?: number[]
}

function Mini({ id, serie }: { id: string; serie: number[] }) {
  const w = 120
  const h = 34
  const max = Math.max(1, ...serie)
  const n = serie.length
  if (n < 2) return null
  const x = (i: number) => (i * w) / (n - 1)
  const y = (v: number) => h - 2 - (Math.max(0, v) / max) * (h - 6)
  const d = serie.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="mt-2 h-[34px] w-full" aria-hidden>
      <defs>
        <linearGradient id={`${id}-f`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--b2-m2)', stopOpacity: 0.4 }} />
          <stop offset="1" style={{ stopColor: 'var(--b2-m2)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${d} L${w} ${h} L0 ${h}Z`} fill={`url(#${id}-f)`} />
      <path d={d} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ stroke: 'var(--b2-m2)' }} />
    </svg>
  )
}

export default function CartoesKpi({ itens, className = '' }: { itens: Kpi[]; className?: string }) {
  if (!itens.length) return null
  return (
    <ul className={`grid grid-cols-2 gap-3 ${className}`}>
      {itens.map((k) => (
        <li key={k.id} className="b2-cartao min-w-0 p-3.5">
          <p className="truncate text-[12px] font-semibold text-b2-suave">{k.rotulo}</p>
          <p className="b2-num mt-1 truncate text-[22px] font-extrabold leading-tight">{k.valor}</p>
          {k.detalhe && <p className="truncate text-[12px] text-b2-fraco">{k.detalhe}</p>}
          {k.serie && k.serie.length > 1 && <Mini id={k.id} serie={k.serie} />}
        </li>
      ))}
    </ul>
  )
}

/** Valores de cada dia a partir do acumulado. */
export function porDiaDoAcumulado(curva: number[]): number[] {
  return curva.map((v, i) => Math.max(0, v - (i ? curva[i - 1] : 0)))
}
