'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { pedirResgate } from '../acoes3'

export default function BotaoTrocar({ codigo, premioId, pode }: { codigo: string; premioId: string; pode: boolean }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <button
        type="button"
        disabled={!pode || pendente}
        onClick={() => {
          if (!window.confirm('Trocar seus pontos por este prêmio?')) return
          iniciar(async () => {
            const r = await pedirResgate(codigo, premioId)
            setMsg(r.ok ? 'Pedido!' : r.erro)
            if (r.ok) router.refresh()
          })
        }}
        className="b2-botao min-h-[40px] px-4 text-[14px]"
      >
        {pendente ? '…' : 'Trocar'}
      </button>
      {msg && <span role="status" className="max-w-[140px] text-right text-[11px] text-b2-suave">{msg}</span>}
    </span>
  )
}
