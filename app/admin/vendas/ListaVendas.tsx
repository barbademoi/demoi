'use client'

import { useState, useTransition } from 'react'
import {
  NOME_CANAL, NOME_STATUS, dataHoraSP, reais,
  type StatusVenda, type VendaCentral,
} from '@/lib/centralVendas/regras'
import { excluirVendaManual, mudarStatusVenda } from './acoes'

const COR_STATUS: Record<StatusVenda, string> = {
  pago: 'border-fire-verde/30 bg-fire-verde/10 text-fire-verde',
  pendente: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  reembolsado: 'border-red-400/30 bg-red-400/10 text-red-300',
  cancelado: 'border-border bg-surface-2 text-text-muted',
  teste: 'border-border bg-surface-2 text-text-muted',
}

function Status({ s }: { s: StatusVenda }) {
  return (
    <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COR_STATUS[s]}`}>
      {NOME_STATUS[s]}
    </span>
  )
}

function Acoes({ v }: { v: VendaCentral }) {
  const [aberto, setAberto] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  if (v.canal === 'checkout') return null

  const mudar = (s: StatusVenda) => iniciar(async () => {
    setErro(null)
    const r = await mudarStatusVenda(v.id, s)
    if (!r.ok) setErro(r.erro)
    else setAberto(false)
  })
  const apagar = () => {
    if (!confirm(`Apagar a venda de ${v.produto} (${reais(v.valorCentavos)})?`)) return
    iniciar(async () => {
      setErro(null)
      const r = await excluirVendaManual(v.id)
      if (!r.ok) setErro(r.erro)
    })
  }

  return (
    <div className="mt-2">
      {!aberto ? (
        <button type="button" onClick={() => setAberto(true)} className="text-xs font-semibold text-text-muted underline hover:text-text">
          Corrigir
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {(['pago', 'pendente', 'reembolsado', 'cancelado'] as StatusVenda[]).filter((s) => s !== v.status).map((s) => (
            <button key={s} type="button" disabled={pendente} onClick={() => mudar(s)}
              className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-text-muted hover:text-text disabled:opacity-50">
              Marcar {NOME_STATUS[s].toLowerCase()}
            </button>
          ))}
          {v.canal === 'manual' && (
            <button type="button" disabled={pendente} onClick={apagar}
              className="rounded-full border border-red-400/40 px-2 py-0.5 text-[11px] font-semibold text-red-300 hover:bg-red-400/10 disabled:opacity-50">
              Apagar
            </button>
          )}
          <button type="button" onClick={() => setAberto(false)} className="px-1 text-[11px] text-text-muted hover:text-text">fechar</button>
        </div>
      )}
      {erro && <p className="mt-1 text-xs text-red-300">{erro}</p>}
    </div>
  )
}

const POR_VEZ = 25

export default function ListaVendas({ vendas, total, limite }: { vendas: VendaCentral[]; total: number; limite: number }) {
  const [mostrar, setMostrar] = useState(POR_VEZ)
  const visiveis = vendas.slice(0, mostrar)
  return (
    <div className="fire-painel mb-5 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-text">Vendas do período</h2>
        <p className="text-xs text-text-muted">
          {total > limite ? `As ${limite} mais recentes de ${total}` : `${total} ${total === 1 ? 'registro' : 'registros'}`}
        </p>
      </div>
      {vendas.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">Nada neste período.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60">
          {visiveis.map((v) => (
            <li key={v.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-text">{v.produto}</p>
                  <p className="mt-0.5 truncate text-xs text-text-muted">
                    {[v.cliente || null, v.email || (v.whatsapp ? `WhatsApp ${v.whatsapp}` : null)].filter(Boolean).join(' · ') || 'Sem nome'}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {dataHoraSP(v.data)} · {NOME_CANAL[v.canal]}{v.forma ? ` · ${v.forma}` : ''}
                  </p>
                  {v.observacao && <p className="mt-0.5 text-xs text-text-muted">{v.observacao}</p>}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`text-sm font-bold tabular-nums ${v.status === 'pago' ? 'text-text' : v.status === 'pendente' ? 'text-text-muted' : 'text-text-muted line-through decoration-1'}`}>
                    {reais(v.valorCentavos)}
                  </span>
                  {v.liquidoCentavos !== null && v.status === 'pago' && (
                    <span className="text-[11px] tabular-nums text-text-muted">líquido {reais(v.liquidoCentavos)}</span>
                  )}
                  <Status s={v.status} />
                </div>
              </div>
              <Acoes v={v} />
            </li>
          ))}
        </ul>
      )}
      {vendas.length > mostrar && (
        <button type="button" onClick={() => setMostrar((m) => m + POR_VEZ)}
          className="mt-2 w-full rounded-xl border border-border py-2 text-sm font-semibold text-text-muted hover:text-text">
          Mostrar mais ({Math.min(POR_VEZ, vendas.length - mostrar)} de {vendas.length - mostrar} restantes)
        </button>
      )}
    </div>
  )
}
