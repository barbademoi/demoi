'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Recarrega os números a cada minuto com a tela à vista (e ao voltar para ela). */
export default function AtualizarSozinho({ segundos = 60 }: { segundos?: number }) {
  const router = useRouter()
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') router.refresh() }
    const id = window.setInterval(tick, segundos * 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [router, segundos])
  return null
}
