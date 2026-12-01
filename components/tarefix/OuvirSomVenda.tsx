'use client'

import { useEffect } from 'react'
import { prepararSom, tocarCaixa } from '@/lib/tarefix/somCaixa'

/**
 * Com o Tarefix aberto na tela, a notificação de venda chega com o cha-ching
 * da caixa registradora (o service worker avisa a página; ele sozinho não
 * toca som). Com o app fechado, toca o som padrão de notificação do celular.
 */
export function OuvirSomVenda() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    // celular só libera áudio depois de um toque: destrava no primeiro toque da página
    const destravar = () => prepararSom()
    document.addEventListener('pointerdown', destravar, { once: true, passive: true })
    const aoMensagem = (e: MessageEvent) => {
      if (e.data?.tipo === 'tarefix-som' && e.data.som === 'caixa' && document.visibilityState === 'visible') tocarCaixa()
    }
    navigator.serviceWorker.addEventListener('message', aoMensagem)
    return () => {
      document.removeEventListener('pointerdown', destravar)
      navigator.serviceWorker.removeEventListener('message', aoMensagem)
    }
  }, [])
  return null
}
