'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { reais, reaisCurto, dataCurta } from '@/lib/bm2/formato'

/**
 * Gráfico do mês: o acumulado (linha e área hachurada no metal) contra o ritmo da meta
 * (tracejado neutro). Um eixo só, em R$. Passe o dedo para ver cada dia.
 *
 * Regras do 2.0 (docs/ideias/barbermeta-2.0.md): ouro escuro nos dados,
 * verde nunca como segunda série, legenda sempre visível, tabela para quem
 * usa leitor de tela.
 */
export default function GraficoMes({
  dias,
  curva,
  reta,
  nomeReta,
  rotuloReta,
  estimativa = false,
  altura = 188,
  titulo = 'Acumulado do mês',
}: {
  dias: string[]
  curva: number[]
  reta: number[]
  nomeReta?: string | null
  /** Legenda inteira da linha tracejada (passa por cima do "Ritmo da meta"). */
  rotuloReta?: string
  estimativa?: boolean
  altura?: number
  titulo?: string
}) {
  const caixa = useRef<HTMLDivElement>(null)
  const uid = useId().replace(/:/g, '')
  const [largura, setLargura] = useState(340)
  const [foco, setFoco] = useState<number | null>(null)

  useEffect(() => {
    const el = caixa.current
    if (!el) return
    const medir = () => setLargura(Math.max(240, Math.round(el.getBoundingClientRect().width)))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const n = dias.length
  const temReta = reta.some((v) => v > 0)
  const pad = { l: 44, r: 12, t: 12, b: 24 }
  const w = largura
  const h = altura
  const iw = w - pad.l - pad.r
  const ih = h - pad.t - pad.b

  const { yMax, ticks } = useMemo(() => {
    const bruto = Math.max(1, ...curva, ...(temReta ? reta : [0]))
    const passo = passoBonito(bruto / 3)
    const topo = Math.ceil(bruto / passo) * passo
    const t: number[] = []
    for (let v = passo; v <= topo + 0.001; v += passo) t.push(v)
    return { yMax: topo, ticks: t }
  }, [curva, reta, temReta])

  if (n < 2) return null

  const x = (i: number) => pad.l + (i * iw) / (n - 1)
  const y = (v: number) => pad.t + ih - (Math.max(0, v) / yMax) * ih
  const linha = (serie: number[]) => serie.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = curva.length > 1
    ? `${linha(curva)} L${x(curva.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`
    : ''
  const ultimo = curva.length - 1

  function moverPara(clientX: number) {
    const el = caixa.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const px = clientX - r.left
    const i = Math.round(((px - pad.l) / iw) * (n - 1))
    setFoco(Math.max(0, Math.min(n - 1, i)))
  }

  const iFoco = foco
  const dicaX = iFoco != null ? x(iFoco) : 0
  const dicaEsq = Math.min(Math.max(dicaX - 80, 4), w - 164)

  return (
    <figure className="m-0">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-b2-suave">
        <span className="flex items-center gap-1.5">
          <span className="b2-enche-x inline-block h-[3px] w-4 rounded-full" aria-hidden />
          {titulo}
        </span>
        {temReta && (
          <span className="flex items-center gap-1.5">
            <svg width="16" height="4" aria-hidden><line x1="0" y1="2" x2="16" y2="2" stroke="rgb(var(--b2-fraco))" strokeWidth="2" strokeDasharray="4 3" /></svg>
            {rotuloReta ?? `Ritmo ${nomeReta ? `da meta ${nomeReta}` : 'da meta'}`}
          </span>
        )}
      </figcaption>
      <div
        ref={caixa}
        className="relative touch-pan-y select-none"
        onPointerMove={(e) => moverPara(e.clientX)}
        onPointerDown={(e) => moverPara(e.clientX)}
        onPointerLeave={() => setFoco(null)}
      >
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${titulo}: ${reais(curva[ultimo] ?? 0)} até ${dataCurta(dias[Math.max(0, ultimo)])}`}>
          <defs>
            <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--b2-m2)', stopOpacity: 0.26 }} />
              <stop offset="1" style={{ stopColor: 'var(--b2-m2)', stopOpacity: 0 }} />
            </linearGradient>
            <pattern id={`${uid}-hach`} width="5" height="5" patternUnits="userSpaceOnUse">
              <rect width="1.6" height="5" style={{ fill: 'var(--b2-m2)' }} opacity="0.5" />
            </pattern>
            <linearGradient id={`${uid}-linha`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" style={{ stopColor: 'var(--b2-m3)' }} />
              <stop offset="0.7" style={{ stopColor: 'var(--b2-m2)' }} />
              <stop offset="1" style={{ stopColor: 'var(--b2-m1)' }} />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="rgb(var(--b2-borda))" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="rgb(var(--b2-fraco))">{reaisCurto(t).replace('R$ ', '')}</text>
            </g>
          ))}
          <line x1={pad.l} x2={w - pad.r} y1={y(0)} y2={y(0)} stroke="rgb(var(--b2-borda))" strokeWidth={1} />
          <text x={pad.l} y={h - 6} fontSize="11" fill="rgb(var(--b2-fraco))">{dataCurta(dias[0])}</text>
          <text x={w - pad.r} y={h - 6} fontSize="11" textAnchor="end" fill="rgb(var(--b2-fraco))">{dataCurta(dias[n - 1])}</text>

          {temReta && <path d={linha(reta)} fill="none" stroke="rgb(var(--b2-fraco))" strokeWidth={2} strokeDasharray="5 4" />}
          {area && <path d={area} fill={`url(#${uid}-area)`} />}
          {area && <path d={area} fill={`url(#${uid}-hach)`} />}
          {curva.length > 1 && <path d={linha(curva)} fill="none" stroke={`url(#${uid}-linha)`} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
          {ultimo >= 0 && (
            <>
              <line x1={x(ultimo)} x2={x(ultimo)} y1={y(curva[ultimo])} y2={y(0)} strokeWidth={1.5} style={{ stroke: 'var(--b2-m1)', strokeOpacity: 0.55 }} />
              <circle cx={x(ultimo)} cy={y(curva[ultimo])} r={6} strokeWidth={3} style={{ fill: 'var(--b2-m1)', stroke: 'rgb(var(--b2-cartao-2))' }} />
            </>
          )}

          {iFoco != null && (
            <g>
              <line x1={dicaX} x2={dicaX} y1={pad.t} y2={y(0)} stroke="rgb(var(--b2-suave))" strokeWidth={1} />
              {iFoco <= ultimo && <circle cx={dicaX} cy={y(curva[iFoco])} r={5} fill="rgb(var(--b2-ouro-dado))" stroke="rgb(var(--b2-sup))" strokeWidth={2} />}
              {temReta && <circle cx={dicaX} cy={y(reta[iFoco] ?? 0)} r={4} fill="rgb(var(--b2-sup))" stroke="rgb(var(--b2-fraco))" strokeWidth={2} />}
            </g>
          )}
        </svg>
        {iFoco != null && (
          <div
            className="pointer-events-none absolute top-0 w-[160px] rounded-xl border border-b2-borda bg-b2-sup2 px-3 py-2 text-[12px] shadow-lg"
            style={{ left: dicaEsq }}
          >
            <div className="font-semibold text-b2-texto">{dataCurta(dias[iFoco])}</div>
            <div className="mt-0.5 flex justify-between gap-2 text-b2-suave">
              <span>Acumulado</span>
              <span className="b2-num text-b2-texto">{iFoco <= ultimo ? reais(curva[iFoco]) : '—'}</span>
            </div>
            {temReta && (
              <div className="flex justify-between gap-2 text-b2-suave">
                <span>Ritmo</span>
                <span className="b2-num text-b2-texto">{reais(reta[iFoco] ?? 0)}</span>
              </div>
            )}
          </div>
        )}
      </div>
      {estimativa && (
        <p className="mt-1 text-[11px] text-b2-fraco">Os dias do meio são estimativa feita a partir dos lançamentos de cada barbeiro. O último ponto é o número oficial.</p>
      )}
      <table className="sr-only">
        <caption>{titulo} por dia</caption>
        <thead><tr><th>Dia</th><th>Acumulado</th>{temReta && <th>Ritmo da meta</th>}</tr></thead>
        <tbody>
          {dias.slice(0, curva.length).map((d, i) => (
            <tr key={d}><td>{dataCurta(d)}</td><td>{reais(curva[i])}</td>{temReta && <td>{reais(reta[i] ?? 0)}</td>}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

function passoBonito(v: number): number {
  if (!(v > 0)) return 1
  const e = Math.pow(10, Math.floor(Math.log10(v)))
  const f = v / e
  const n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return n * e
}
