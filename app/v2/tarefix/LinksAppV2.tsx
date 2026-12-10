'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { painelParaV2 } from '@/lib/tarefix/rotaV2'
import { paraFireV2 } from '@/lib/centralVendas/rotaV2'

/**
 * Os links das telas do Tarefix e do Extrafix apontam para /tarefix/painel/...
 * Um clique neles, dentro do 2.0, vai para a mesma tela aqui dentro (e os de
 * Mentorados, para a Demôi Fire do 2.0).
 */
export default function LinksAppV2() {
  const router = useRouter()
  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!a || !a.closest('.tf-v2') || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const href = a.getAttribute('href') ?? ''
      const destino = painelParaV2(href) ?? paraFireV2(href)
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
