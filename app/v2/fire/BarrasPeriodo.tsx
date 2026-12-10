'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { reais } from '@/lib/bm2/formato'

/**
 * Faturamento do período em barras de metal (um eixo só, em R$). O melhor
 * dia (ou mês) fica em metal polido; os outros, no metal mais apagado.
 * Passe o dedo ou o mouse para ver cada barra. Tabela para leitor de tela.
 */
export default function BarrasPeriodo({
  serie,
  granularidade,
  altura = 176,
}: {
  serie: { chave: string; rotulo: string; valor: number; vendas: number }[]
  granularidade: 'dia' | 'mes'
  altura?: number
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

  const n = serie.length
  if (n === 0) return null
  const pad = { l: 44, r: 8, t: 10, b: 24 }
  const iw = largura - pad.l - pad.r
  const ih = altura - pad.t - pad.b
  const bruto = Math.max(1, ...serie.map((p) => p.valor))
  const passo = passoBonito(bruto / 3)
  const topo = Math.ceil(bruto / passo) * passo
  const ticks: number[] = []
  for (let v = passo; v <= topo + 0.001; v += passo) ticks.push(v)
  const y = (v: number) => pad.t + ih - (Math.max(0, v) / topo) * ih
  const slot = iw / n
  // barra fina, com 2px de folga entre elas (no mínimo)
  const bw = Math.max(2, Math.min(28, slot - Math.max(2, slot * 0.35)))
  const melhor = serie.reduce((m, p, i) => (p.valor > serie[m].valor ? i : m), 0)
  const temVenda = serie.some((p) => p.valor > 0)
  const unidade = granularidade === 'dia' ? 'dia' : 'mês'

  function moverPara(clientX: number) {
    const el = caixa.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const i = Math.floor((clientX - r.left - pad.l) / slot)
    setFoco(i >= 0 && i < n ? i : null)
  }

  const f = foco != null ? serie[foco] : null
  const fx = foco != null ? pad.l + slot * foco + slot / 2 : 0
  const dicaEsq = Math.min(Math.max(fx - 74, 4), largura - 152)

  return (
    <figure className="m-0">
      <div
        ref={caixa}
        className="relative touch-pan-y select-none"
        onPointerMove={(e) => moverPara(e.clientX)}
        onPointerDown={(e) => moverPara(e.clientX)}
        onPointerLeave={() => setFoco(null)}
      >
        <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={`Faturamento por ${unidade}. Melhor ${unidade}: ${serie[melhor].rotulo}, ${reais(serie[melhor].valor)}.`}>
          <defs>
            <linearGradient id={`${uid}-forte`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--b2-m1)' }} />
              <stop offset="0.5" style={{ stopColor: 'var(--b2-m2)' }} />
              <stop offset="1" style={{ stopColor: 'var(--b2-m3)' }} />
            </linearGradient>
            <linearGradient id={`${uid}-fraco`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--b2-m2)', stopOpacity: 0.72 }} />
              <stop offset="1" style={{ stopColor: 'var(--b2-m3)', stopOpacity: 0.5 }} />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={largura - pad.r} y1={y(t)} y2={y(t)} stroke="rgb(var(--b2-borda))" strokeWidth="1" />
              <text x={pad.l - 6} y={y(t) + 4} fontSize="11" textAnchor="end" fill="rgb(var(--b2-fraco))">{eixo(t)}</text>
            </g>
          ))}
          <line x1={pad.l} x2={largura - pad.r} y1={y(0)} y2={y(0)} stroke="rgb(var(--b2-sup3))" strokeWidth="1" />
          {serie.map((p, i) => {
            if (p.valor <= 0) return null
            const h = Math.max(3, y(0) - y(p.valor))
            const x = pad.l + slot * i + (slot - bw) / 2
            const r = Math.min(4, bw / 2)
            const topoY = y(0) - h
            // canto arredondado só em cima, preso na base
            const d = `M${x},${y(0)} V${topoY + r} Q${x},${topoY} ${x + r},${topoY} H${x + bw - r} Q${x + bw},${topoY} ${x + bw},${topoY + r} V${y(0)} Z`
            return (
              <path
                key={p.chave}
                d={d}
                fill={`url(#${uid}-${i === melhor ? 'forte' : 'fraco'})`}
                opacity={foco == null || foco === i ? 1 : 0.55}
              />
            )
          })}
          <text x={pad.l} y={altura - 6} fontSize="11" fill="rgb(var(--b2-fraco))">{serie[0].rotulo}</text>
          {n > 1 && <text x={largura - pad.r} y={altura - 6} fontSize="11" textAnchor="end" fill="rgb(var(--b2-fraco))">{serie[n - 1].rotulo}</text>}
        </svg>
        {f && (
          <div className="pointer-events-none absolute top-0 z-10 w-[148px] rounded-xl bg-b2-sup2 px-3 py-2 text-[12px] shadow-lg ring-1 ring-b2-borda" style={{ left: dicaEsq }}>
            <div className="font-semibold text-b2-texto">{f.rotulo}</div>
            <div className="text-b2-texto">{reais(f.valor)}</div>
            <div className="text-b2-suave">{f.vendas} {f.vendas === 1 ? 'venda' : 'vendas'}</div>
          </div>
        )}
      </div>
      {!temVenda && <p className="mt-1 text-[13px] text-b2-suave">Nenhuma venda paga neste período.</p>}
      <table className="sr-only">
        <caption>Faturamento por {unidade}</caption>
        <thead><tr><th>{granularidade === 'dia' ? 'Dia' : 'Mês'}</th><th>Faturamento</th><th>Vendas</th></tr></thead>
        <tbody>
          {serie.map((p) => (
            <tr key={p.chave}><td>{p.rotulo}</td><td>{reais(p.valor)}</td><td>{p.vendas}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

function passoBonito(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, v))))
  const m = v / p
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p
}

function eixo(v: number): string {
  if (v >= 1000) return `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: v >= 10000 ? 0 : 1 })} mil`
  return `${Math.round(v)}`
}
