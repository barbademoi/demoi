'use client'

/**
 * Faturamento por dia (até 62 dias) ou por mês: uma série só, barras finas em
 * laranja (a cor da marca), grade discreta e o valor de cada barra ao passar o dedo/mouse.
 * A área de toque é a coluna inteira, não só a barra (dia de R$ 0 também
 * mostra o "nenhuma venda"). Embaixo, a mesma série em tabela.
 */

import { useState } from 'react'
import { reais, reaisEixo, type PontoSerie } from '@/lib/centralVendas/regras'

const ALTURA = 176

/** Teto "redondo" do eixo e o passo das linhas da grade (3 linhas). */
function escala(max: number): { teto: number; passo: number } {
  if (max <= 0) return { teto: 10000, passo: 5000 }
  const bruto = max / 3
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)))
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto) ?? 10 * pot
  return { teto: passo * Math.ceil(max / passo), passo }
}

export default function GraficoVendas({ serie, granularidade }: { serie: PontoSerie[]; granularidade: 'dia' | 'mes' }) {
  const [foco, setFoco] = useState<number | null>(null)
  const max = serie.reduce((m, p) => Math.max(m, p.totalCentavos), 0)
  const { teto, passo } = escala(max)
  const linhas: number[] = []
  for (let v = passo; v <= teto + 1; v += passo) linhas.push(v)
  // menos datas no eixo do celular, para não encostarem
  const cadaRotulo = Math.max(1, Math.ceil(serie.length / (granularidade === 'dia' ? 8 : 12)))
  const cadaRotuloCelular = Math.max(1, Math.ceil(serie.length / 4))
  const total = serie.reduce((s, p) => s + p.totalCentavos, 0)
  const melhor = serie.reduce<PontoSerie | null>((m, p) => (p.totalCentavos > (m?.totalCentavos ?? 0) ? p : m), null)
  const ponto = foco !== null ? serie[foco] : null

  return (
    <div className="fire-painel mb-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-fire-texto">Faturamento bruto por {granularidade === 'dia' ? 'dia' : 'mês'}</h2>
        <p className="text-xs text-text-muted">
          {ponto
            ? <><span className="font-semibold text-text">{ponto.rotulo}</span> · {ponto.vendas ? `${ponto.vendas} ${ponto.vendas === 1 ? 'venda' : 'vendas'} · ${reais(ponto.totalCentavos)}` : 'nenhuma venda'}</>
            : melhor ? <>Melhor {granularidade === 'dia' ? 'dia' : 'mês'}: <span className="font-semibold text-text">{melhor.rotulo}</span> · {reais(melhor.totalCentavos)}</> : 'Nenhuma venda paga no período'}
        </p>
      </div>

      <div
        className="mt-6 flex gap-2"
        role="img"
        aria-label={`Faturamento por ${granularidade === 'dia' ? 'dia' : 'mês'}: ${serie.length} ${granularidade === 'dia' ? 'dias' : 'meses'}, total ${reais(total)}${melhor ? `, melhor ${melhor.rotulo} com ${reais(melhor.totalCentavos)}` : ''}.`}
      >
        {/* eixo */}
        <div className="relative w-14 shrink-0 text-[10px] tabular-nums text-text-muted" style={{ height: ALTURA }} aria-hidden>
          {linhas.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(v / teto) * 100}%` }}>{reaisEixo(v)}</span>
          ))}
          <span className="absolute bottom-0 right-0 translate-y-1/2">R$ 0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative border-b border-border" style={{ height: ALTURA }} onMouseLeave={() => setFoco(null)}>
            {linhas.map((v) => (
              <div key={v} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-fire-texto/[0.06]" style={{ bottom: `${(v / teto) * 100}%` }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex items-stretch gap-[2px]">
              {serie.map((p, i) => {
                const h = teto ? (p.totalCentavos / teto) * 100 : 0
                const ativo = foco === i
                return (
                  <button
                    key={p.chave}
                    type="button"
                    onMouseEnter={() => setFoco(i)}
                    onFocus={() => setFoco(i)}
                    onBlur={() => setFoco(null)}
                    onClick={() => setFoco(ativo ? null : i)}
                    className={`relative flex min-w-0 flex-1 items-end justify-center rounded-sm outline-none transition-colors ${ativo ? 'bg-fire-texto/[0.05]' : ''} focus-visible:ring-1 focus-visible:ring-fire-marca`}
                    aria-label={`${p.rotulo}: ${p.vendas ? `${p.vendas} ${p.vendas === 1 ? 'venda' : 'vendas'}, ${reais(p.totalCentavos)}` : 'nenhuma venda'}`}
                  >
                    {p.totalCentavos > 0 && (
                      <span
                        className={`block w-full max-w-[24px] rounded-t-[4px] bg-gradient-to-t ${ativo ? 'from-fire-marca to-[rgb(var(--fire-marca-brilho))] shadow-[0_0_16px_rgb(var(--fire-marca)/0.6)]' : 'from-fire-marca-forte to-fire-marca-clara'}`}
                        style={{ height: `${Math.max(h, 1.5)}%` }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="mt-1.5 flex gap-[2px] text-[10px] tabular-nums text-text-muted" aria-hidden>
            {serie.map((p, i) => (
              <span key={p.chave} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">
                <span className="hidden sm:inline">{i % cadaRotulo === 0 ? p.rotulo : ''}</span>
                <span className="sm:hidden">{i % cadaRotuloCelular === 0 ? p.rotulo : ''}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-semibold text-text-muted hover:text-text">Ver em tabela</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-fire-painel text-text-muted">
              <tr>
                <th className="py-1.5 font-semibold">{granularidade === 'dia' ? 'Dia' : 'Mês'}</th>
                <th className="py-1.5 text-right font-semibold">Vendas</th>
                <th className="py-1.5 text-right font-semibold">Faturamento</th>
              </tr>
            </thead>
            <tbody>
              {serie.map((p) => (
                <tr key={p.chave} className="border-t border-border/50 text-text">
                  <td className="py-1.5">{p.rotulo}</td>
                  <td className="py-1.5 text-right tabular-nums">{p.vendas}</td>
                  <td className="py-1.5 text-right tabular-nums">{reais(p.totalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
