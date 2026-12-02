'use client'

import { useState, useTransition } from 'react'
import { reenviarVendasDeHoje } from '@/app/tarefix/painel/vendas/acoesReenviar'

/** Botão discreto: manda de novo para o celular os avisos de venda de hoje. */
export function ReenviarVendas() {
  const [pendente, iniciar] = useTransition()
  const [texto, setTexto] = useState<string | null>(null)
  return (
    <div className="mt-6 text-center">
      <button
        type="button"
        disabled={pendente}
        className="text-sm font-bold text-tf-suave underline disabled:opacity-60"
        onClick={() =>
          iniciar(async () => {
            setTexto(null)
            try {
              const r = await reenviarVendasDeHoje()
              setTexto(r.ok ? `Pronto: ${r.enviadas} aviso${r.enviadas === 1 ? '' : 's'} de venda reenviado${r.enviadas === 1 ? '' : 's'} para o seu celular.` : r.erro)
            } catch {
              setTexto('Sem conexão. Tente de novo.')
            }
          })
        }
      >
        {pendente ? 'Reenviando…' : '🔔 Reenviar para o meu celular os avisos de venda de hoje'}
      </button>
      {texto && <p className="mt-2 text-sm">{texto}</p>}
    </div>
  )
}
