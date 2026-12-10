/**
 * Três anéis estilo relógio, em metal polido. O de fora usa o metal escolhido
 * pelo dono; os outros dois, metais escuros que combinam com ele
 * (--b2-a2-* e --b2-a3-*, ver bm2.css). Passou de 100%: o anel fecha e o
 * texto mostra o número de verdade.
 */

export interface InfoAnel {
  rotulo: string
  /** Fração do anel (1 = cheio). */
  fracao: number
  /** Texto grande da legenda, ex.: "76%" ou "5 de 7". */
  texto: string
  /** Complemento curto, ex.: "do Ouro". */
  detalhe?: string
}

const CORES = [
  ['var(--b2-m1)', 'var(--b2-m2)', 'var(--b2-m3)'],
  ['var(--b2-a2-1)', 'var(--b2-a2-2)', 'var(--b2-a2-3)'],
  ['var(--b2-a3-1)', 'var(--b2-a3-2)', 'var(--b2-a3-3)'],
] as const

export function amostraAnel(i: number): string {
  const [a, b, c] = CORES[i] ?? CORES[0]
  return `linear-gradient(160deg, ${a} 0%, ${b} 48%, ${c} 56%, ${b} 100%)`
}

export default function AneisTriplos({
  id,
  aneis,
  tamanho = 140,
  traco,
  legenda = true,
  centro,
  vertical = false,
}: {
  /** Único na página (vira o id dos degradês). */
  id: string
  aneis: InfoAnel[]
  tamanho?: number
  traco?: number
  legenda?: boolean
  centro?: React.ReactNode
  /** Legenda embaixo dos anéis (em vez de ao lado). */
  vertical?: boolean
}) {
  const st = traco ?? Math.max(9, Math.round(tamanho / 11))
  const vao = Math.max(2, Math.round(st / 4))
  const c = tamanho / 2
  const lista = aneis.slice(0, 3)
  const resumo = lista.map((a) => `${a.rotulo}: ${a.texto}${a.detalhe ? ` ${a.detalhe}` : ''}`).join('; ')

  return (
    <div className={`flex ${vertical ? 'flex-col items-center gap-3' : 'items-center gap-4'}`}>
      <div className="relative shrink-0" style={{ width: tamanho, height: tamanho }}>
        <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} role="img" aria-label={resumo}>
          <defs>
            {lista.map((_, i) => (
              <linearGradient key={i} id={`${id}-g${i}`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: CORES[i][0] }} />
                <stop offset="0.48" style={{ stopColor: CORES[i][1] }} />
                <stop offset="0.55" style={{ stopColor: CORES[i][2] }} />
                <stop offset="1" style={{ stopColor: CORES[i][1] }} />
              </linearGradient>
            ))}
          </defs>
          {lista.map((a, i) => {
            const r = c - st / 2 - i * (st + vao)
            if (r <= st / 2) return null
            const volta = 2 * Math.PI * r
            const f = Math.max(0, Math.min(1, Number.isFinite(a.fracao) ? a.fracao : 0))
            return (
              <g key={i}>
                <circle cx={c} cy={c} r={r} fill="none" strokeWidth={st} style={{ stroke: CORES[i][1], strokeOpacity: 0.16 }} />
                {f > 0 && (
                  <circle
                    className="b2-anel-arco"
                    cx={c}
                    cy={c}
                    r={r}
                    fill="none"
                    stroke={`url(#${id}-g${i})`}
                    strokeWidth={st}
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(0.01, f * volta)} ${volta}`}
                    transform={`rotate(-90 ${c} ${c})`}
                    style={{ animationDelay: `${i * 0.12}s` }}
                  />
                )}
              </g>
            )
          })}
        </svg>
        {centro && <div className="absolute inset-0 grid place-items-center text-center">{centro}</div>}
      </div>
      {legenda && (
        <ul className={`min-w-0 ${vertical ? 'grid w-full grid-cols-3 gap-2' : 'flex-1 space-y-2.5'}`}>
          {lista.map((a, i) => (
            <li key={i} className={`min-w-0 ${vertical ? 'text-center' : ''}`}>
              <span className={`flex items-center gap-1.5 text-[12px] text-b2-suave ${vertical ? 'justify-center' : ''}`}>
                <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: amostraAnel(i) }} />
                <span className="truncate">{a.rotulo}</span>
              </span>
              <span className="b2-num block text-[20px] font-extrabold leading-tight">{a.texto}</span>
              {a.detalhe && <span className="block truncate text-[12px] text-b2-fraco">{a.detalhe}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
