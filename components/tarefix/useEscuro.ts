'use client'

import { useEffect, useState } from 'react'

/** O checkout acompanha o tema do painel: o escolhido em Ajustes ou o do celular. */
export function useEscuro() {
  const [escuro, setEscuro] = useState(false)
  useEffect(() => {
    const escolhido = document.documentElement.getAttribute('data-tf-tema')
    if (escolhido === 'light' || escolhido === 'dark') {
      setEscuro(escolhido === 'dark')
      return
    }
    const m = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!m) return
    setEscuro(m.matches)
    const mudou = (e: MediaQueryListEvent) => setEscuro(e.matches)
    m.addEventListener?.('change', mudou)
    return () => m.removeEventListener?.('change', mudou)
  }, [])
  return escuro
}
