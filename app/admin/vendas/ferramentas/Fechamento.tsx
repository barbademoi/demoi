'use client'

import { useState, useTransition } from 'react'
import type { ResultadoFechamento } from '@/lib/centralVendas/fechamentoServidor'
import { fechamentoAgoraAcao } from './acoes'

type Linha = { dia: string; titulo: string; corpo: string; enviado_em: string | null; aparelhos: number | null }

/** O fechamento das 8h: o último que saiu e o botão de mandar o de ontem agora. */
export default function Fechamento({ ultimos }: { ultimos: Linha[] }) {
  const [pendente, iniciar] = useTransition()
  const [r, setR] = useState<ResultadoFechamento | null>(null)
  const ultimo = ultimos[0]

  return (
    <section className="fire-painel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-fire-texto">Fechamento das 8h</h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-fire-suave">
            Todo dia às 8h chega no celular o resumo de ontem: faturamento, lucro, o mais vendido, a comparação com a semana passada, cliques nos links e pedidos abertos. Chega só no app Demôi Fire, nos aparelhos em que você tocou em Ligar avisos.
          </p>
        </div>
        <button
          type="button"
          disabled={pendente}
          onClick={() => iniciar(async () => setR(await fechamentoAgoraAcao()))}
          className="btn-primary !px-4 !py-2 text-sm disabled:opacity-60"
        >
          {pendente ? 'Mandando…' : 'Mandar o de ontem agora'}
        </button>
      </div>

      {r && (
        <div className={`mt-4 rounded-xl border p-3 text-sm ${r.ok ? 'border-fire-borda bg-fire-fundo' : 'border-fire-vermelho/30 bg-fire-vermelho/[0.08] text-red-200'}`}>
          {r.ok ? (
            <>
              <p className="font-semibold text-fire-texto">{r.titulo}</p>
              <p className="mt-0.5 text-fire-suave">{r.corpo}</p>
              <p className="mt-2 text-xs text-fire-suave">{r.enviado ? `Enviado para ${r.aparelhos} ${r.aparelhos === 1 ? 'aparelho' : 'aparelhos'}.` : r.motivo}</p>
            </>
          ) : r.erro}
        </div>
      )}

      {!r && ultimo && (
        <div className="mt-4 rounded-xl border border-fire-borda bg-fire-fundo p-3 text-sm">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fire-suave">Último · {ultimo.dia.split('-').reverse().join('/')}</p>
          <p className="mt-1 font-semibold text-fire-texto">{ultimo.titulo}</p>
          <p className="mt-0.5 text-fire-suave">{ultimo.corpo}</p>
        </div>
      )}
    </section>
  )
}
