'use client'

import { useEffect, useState } from 'react'

/** Bloco com "Fechar" que fica escondido neste aparelho depois de fechado. */
export function Fechavel({ chave, children }: { chave: string; children: React.ReactNode }) {
  const [fechado, setFechado] = useState(false)
  useEffect(() => {
    try {
      setFechado(localStorage.getItem(chave) === '1')
    } catch {
      /* sem armazenamento: continua aparecendo */
    }
  }, [chave])
  if (fechado) return null
  return (
    <div className="relative">
      {children}
      <button
        type="button"
        onClick={() => {
          setFechado(true)
          try {
            localStorage.setItem(chave, '1')
          } catch {
            /* ok */
          }
        }}
        className="absolute right-3 top-3 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/80"
        aria-label="Fechar o aviso"
      >
        Fechar ✕
      </button>
    </div>
  )
}
