'use client'

import { useState, useTransition } from 'react'
import { reenviarAvisoDeVenda } from '@/app/tarefix/painel/vendas/acoesReenviar'

/** Na lista de vendas de hoje: se o aviso chegou no celular e o botão de reenviar. */
export function ReenviarUmaVenda({ id, entrega }: { id: string; entrega: 'chegou' | 'nao' | null }) {
  const [pendente, iniciar] = useTransition()
  const [feito, setFeito] = useState<string | null>(null)
  return (
    <span className="flex shrink-0 flex-col items-end gap-0.5">
      {entrega === 'chegou' && !feito && <span className="text-[11px] font-bold text-[#0E7A3B]">✓ chegou</span>}
      {entrega === 'nao' && !feito && <span className="text-[11px] font-bold text-[#B54708]">não chegou</span>}
      <button
        type="button"
        disabled={pendente}
        title="Reenviar o aviso desta venda para o meu celular"
        className={`rounded-full px-2.5 py-1 text-xs font-bold ${entrega === 'nao' ? 'bg-[#B54708] text-white' : 'border border-tf-borda text-tf-suave'} disabled:opacity-60`}
        onClick={() =>
          iniciar(async () => {
            try {
              const r = await reenviarAvisoDeVenda(id)
              setFeito(r.ok ? 'reenviado ✓' : r.erro)
            } catch {
              setFeito('sem conexão')
            }
          })
        }
      >
        {pendente ? '…' : feito ?? '🔔 reenviar'}
      </button>
    </span>
  )
}
