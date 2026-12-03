'use client'

import { useEffect } from 'react'

/** Recarrega a página depois de alguns segundos (enquanto o acesso é criado). */
export function AtualizarSozinho({ segundos = 4 }: { segundos?: number }) {
  useEffect(() => {
    const t = setTimeout(() => window.location.reload(), segundos * 1000)
    return () => clearTimeout(t)
  }, [segundos])
  return null
}
