'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from './Icone'
import { gerarDiagnosticoAgora } from '@/app/v2/acoes3'

export default function BotaoDiagnostico({ temAgora }: { temAgora: boolean }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [msg, setMsg] = useState<string | null>(null)
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={pendente}
        onClick={() => iniciar(async () => {
          const r = await gerarDiagnosticoAgora()
          setMsg(r.ok ? (r.msg ?? null) : r.erro)
          router.refresh()
        })}
        className={`${temAgora ? 'b2-botao-2' : 'b2-botao'} w-full`}
      >
        {pendente
          ? <><span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent" aria-hidden />Pensando nos números…</>
          : <><Icone nome="atualizar" tamanho={18} />{temAgora ? 'Atualizar com os números de agora' : 'Ver o diagnóstico agora'}</>}
      </button>
      {msg && <p role="status" className="mt-1.5 text-center text-[12px] text-b2-suave">{msg}</p>}
    </div>
  )
}
