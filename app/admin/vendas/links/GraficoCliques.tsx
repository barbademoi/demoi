'use client'

/**
 * Cliques por dia (até 62 dias) ou por mês: uma série só (todos os links ou
 * o link escolhido), barras finas em laranja, grade discreta e o número de
 * cada barra ao passar o dedo/mouse. A área de toque é a coluna inteira.
 * Embaixo, a mesma série em tabela.
 */

import { useState } from 'react'
import type { PontoCliques } from '@/lib/centralVendas/links'

const ALTURA = 168

/** Teto inteiro e "redondo" do eixo e o passo das linhas da grade (até 3 linhas). */
function escala(max: number): { teto: number; passo: number } {
  if (max <= 3) return { teto: 3, passo: 1 }
  const bruto = max / 3
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)))
  const passo = Math.max(1, [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= bruto && Number.isInteger(p)) ?? 10 * pot)
  return { teto: passo * Math.ceil(max / passo), passo }
}

const n = (v: number) => v.toLocaleString('pt-BR')
const cliquesTexto = (v: number) => (v ? `${n(v)} ${v === 1 ? 'clique' : 'cliques'}` : 'nenhum clique')

export default function GraficoCliques({ serie, porLink, granularidade }: {
  serie: PontoCliques[]
  porLink: { id: string; nome: string; serie: number[] }[]
  granularidade: 'dia' | 'mes'
}) {
  const [foco, setFoco] = useState<number | null>(null)
  const [escolhido, setEscolhido] = useState<string>('')
  const doLink = porLink.find((l) => l.id === escolhido)
  const valores = doLink ? doLink.serie : serie.map((p) => p.cliques)
  const max = valores.reduce((m, v) => Math.max(m, v), 0)
  const { teto, passo } = escala(max)
  const linhas: number[] = []
  for (let v = passo; v <= teto; v += passo) linhas.push(v)
  const cadaRotulo = Math.max(1, Math.ceil(serie.length / (granularidade === 'dia' ? 8 : 12)))
  const cadaRotuloCelular = Math.max(1, Math.ceil(serie.length / 4))
  const total = valores.reduce((s, v) => s + v, 0)
  let melhor: number | null = null
  for (let i = 0; i < valores.length; i++) if (valores[i] > 0 && (melhor === null || valores[i] > valores[melhor])) melhor = i
  const unidade = granularidade === 'dia' ? 'dia' : 'mês'

  return (
    <div className="fire-painel mb-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-fire-texto">Cliques por {unidade}</h2>
        {porLink.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-fire-suave">
            <span className="sr-only">Mostrar os cliques de</span>
            <select
              value={escolhido}
              onChange={(e) => { setEscolhido(e.target.value); setFoco(null) }}
              className="input !h-auto max-w-[14rem] !py-1.5 !text-xs"
            >
              <option value="">Todos os links</option>
              {porLink.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="mt-1 text-xs text-text-muted">
        {foco !== null
          ? <><span className="font-semibold text-text">{serie[foco].rotulo}</span> · {cliquesTexto(valores[foco])}</>
          : melhor !== null
            ? <>{n(total)} no período · melhor {unidade}: <span className="font-semibold text-text">{serie[melhor].rotulo}</span> com {cliquesTexto(valores[melhor])}</>
            : 'Nenhum clique no período'}
      </p>

      <div
        className="mt-5 flex gap-2"
        role="img"
        aria-label={`Cliques por ${unidade}${doLink ? ` do link ${doLink.nome}` : ''}: ${serie.length} ${granularidade === 'dia' ? 'dias' : 'meses'}, total ${n(total)}${melhor !== null ? `, melhor ${serie[melhor].rotulo} com ${n(valores[melhor])}` : ''}.`}
      >
        <div className="relative w-8 shrink-0 text-[10px] tabular-nums text-text-muted" style={{ height: ALTURA }} aria-hidden>
          {linhas.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(v / teto) * 100}%` }}>{n(v)}</span>
          ))}
          <span className="absolute bottom-0 right-0 translate-y-1/2">0</span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative border-b border-border" style={{ height: ALTURA }} onMouseLeave={() => setFoco(null)}>
            {linhas.map((v) => (
              <div key={v} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-fire-texto/[0.06]" style={{ bottom: `${(v / teto) * 100}%` }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex items-stretch gap-[2px]">
              {serie.map((p, i) => {
                const v = valores[i] ?? 0
                const h = teto ? (v / teto) * 100 : 0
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
                    aria-label={`${p.rotulo}: ${cliquesTexto(v)}`}
                  >
                    {v > 0 && (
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
                <th className="py-1.5 text-right font-semibold">Cliques</th>
                {!doLink && <th className="py-1.5 text-right font-semibold">Pessoas</th>}
              </tr>
            </thead>
            <tbody>
              {serie.map((p, i) => (
                <tr key={p.chave} className="border-t border-border/50 text-text">
                  <td className="py-1.5">{p.rotulo}</td>
                  <td className="py-1.5 text-right tabular-nums">{n(valores[i] ?? 0)}</td>
                  {!doLink && <td className="py-1.5 text-right tabular-nums">{n(p.visitantes)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
