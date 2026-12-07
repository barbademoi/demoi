'use client'

import { useState } from 'react'
import { IconeItem } from '@/components/comprar/IconeItem'
import { enderecoDaPagina, type PaginaVenda } from '@/lib/centralVendas/links'
import { BotaoCopiar, FormLink } from './FormLink'

function Logo({ app }: { app: PaginaVenda['app'] }) {
  if (app === 'barbermeta' || app === 'tarefix' || app === 'extrafix' || app === 'brindoleta') return <IconeItem item={app} tamanho={40} />
  if (app === 'loja') {
    return (
      <span className="grid h-10 w-10 shrink-0 grid-cols-2 gap-0.5 rounded-[10px] bg-fire-fundo p-1" aria-hidden>
        <IconeItem item="barbermeta" tamanho={15} />
        <IconeItem item="tarefix" tamanho={15} />
        <IconeItem item="extrafix" tamanho={15} />
        <IconeItem item="brindoleta" tamanho={15} />
      </span>
    )
  }
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-fire-marca/15 text-fire-marca-clara" aria-hidden>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z" /><circle cx="7.5" cy="7.5" r="1.5" />
      </svg>
    </span>
  )
}

/**
 * As páginas de venda dos apps, com logo e um toque para copiar. "Rastrear"
 * cria um link curto para a mesma página, para ver cliques e vendas.
 */
export default function PaginasVenda({ paginas }: { paginas: PaginaVenda[] }) {
  const [rastrear, setRastrear] = useState<PaginaVenda | null>(null)
  return (
    <section className="mb-6">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-fire-texto">Páginas de venda</h2>
          <p className="text-xs text-fire-suave">Copie e cole onde quiser. Para saber quantos clicaram e compraram, toque em Rastrear.</p>
        </div>
      </div>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {paginas.map((p) => (
          <li key={p.caminho} className="fire-painel min-w-0 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <Logo app={p.app} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-fire-texto">{p.nome}</p>
                <p className="truncate text-xs text-fire-suave">{p.detalhe}</p>
              </div>
              <BotaoCopiar texto={enderecoDaPagina(p.caminho, true)} />
              <button
                type="button"
                onClick={() => setRastrear(p)}
                title="Criar um link curto para ver cliques e vendas desta página"
                className="shrink-0 rounded-lg border border-fire-borda px-2.5 py-1 text-xs font-semibold text-fire-suave transition hover:border-fire-marca/50 hover:text-fire-texto"
              >
                Rastrear
              </button>
            </div>
            <a
              href={p.caminho}
              target="_blank"
              rel="noreferrer"
              className="mt-3 block break-all rounded-xl border border-fire-borda bg-fire-fundo px-3 py-2 font-mono text-xs font-semibold text-fire-texto transition hover:border-fire-marca/40"
            >
              {enderecoDaPagina(p.caminho)}
            </a>
          </li>
        ))}
      </ul>
      {rastrear && (
        <FormLink
          inicial={{ nome: rastrear.curto ?? rastrear.nome, destino: rastrear.caminho }}
          onFechar={() => setRastrear(null)}
        />
      )}
    </section>
  )
}
