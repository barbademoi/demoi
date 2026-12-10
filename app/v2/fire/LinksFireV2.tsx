'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { paraFireV2 } from '@/lib/centralVendas/rotaV2'

/**
 * Rede de segurança dos links: alguns botões das telas antigas (feitos para
 * o app laranja) ainda apontam para /admin/... Um clique neles, dentro da
 * Demôi Fire do 2.0, vai para a mesma tela aqui dentro.
 */
export default function LinksFireV2() {
  const router = useRouter()
  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !a.closest('.fire-v2') || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const destino = paraFireV2(a.getAttribute('href') ?? '')
      if (!destino) return
      e.preventDefault()
      e.stopPropagation()
      router.push(destino)
    }
    document.addEventListener('click', aoClicar, true)
    return () => document.removeEventListener('click', aoClicar, true)
  }, [router])
  return null
}
