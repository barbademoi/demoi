'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { apagarTemporada, encerrarTemporada } from '../acoes3'

export default function AcoesTemporada({ id, fase }: { id: string; fase: 'antes' | 'rolando' | 'acabou' }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  return (
    <div className="mt-3 flex justify-end gap-2">
      {fase === 'rolando' && (
        <button type="button" disabled={pendente} className="min-h-[40px] rounded-xl px-3 text-[13px] text-b2-suave underline-offset-2 hover:underline"
          onClick={() => { if (window.confirm('Encerrar a temporada hoje? O ranking fica como está.')) iniciar(async () => { await encerrarTemporada(id); router.refresh() }) }}>
          Encerrar hoje
        </button>
      )}
      <button type="button" disabled={pendente} className="min-h-[40px] rounded-xl px-3 text-[13px] text-b2-alerta-texto underline-offset-2 hover:underline"
        onClick={() => { if (window.confirm('Apagar esta temporada?')) iniciar(async () => { await apagarTemporada(id); router.refresh() }) }}>
        Apagar
      </button>
    </div>
  )
}
