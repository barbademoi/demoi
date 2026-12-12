'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { salvarVinculo } from '../acoes3'

/** Quem é este barbeiro no Tarefix/Extrafix (o sistema tenta pelo nome; o dono corrige). */
export default function EscolherColaborador({ barbeiroId, atual, automatico, colaboradores }: {
  barbeiroId: string
  atual: string | null
  automatico: boolean
  colaboradores: { id: string; nome: string }[]
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  return (
    <label className="mt-1 block text-[12px] text-b2-suave">
      <span className="flex items-center justify-between gap-2">
        <span>Nas Tarefas e no Turbo de Vendas</span>
        {atual && automatico && <span className="text-[11px] text-b2-fraco">achado pelo nome</span>}
      </span>
      <select
        value={atual ?? ''}
        disabled={pendente}
        onChange={(e) => iniciar(async () => { await salvarVinculo(barbeiroId, e.target.value || null); router.refresh() })}
        className="mt-1 min-h-[36px] w-full rounded-lg border border-b2-borda bg-b2-sup2 px-2 text-[13px] text-b2-texto"
        aria-label="Quem é este barbeiro nas Tarefas e no Turbo de Vendas"
      >
        <option value="">Ninguém</option>
        {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    </label>
  )
}
