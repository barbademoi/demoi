'use client'

import { useState } from 'react'

/** Botão "Copiar" (senha provisória). */
export function Copiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className="shrink-0 rounded-full border border-[#26262a] px-3 py-1 text-sm font-bold"
      onClick={() => {
        navigator.clipboard?.writeText(texto).then(
          () => {
            setOk(true)
            setTimeout(() => setOk(false), 2000)
          },
          () => {}
        )
      }}
    >
      {ok ? 'Copiado ✓' : 'Copiar'}
    </button>
  )
}
