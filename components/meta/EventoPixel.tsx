'use client'

import { useEffect } from 'react'
import { rastrearEvento } from '@/lib/pixel'

/**
 * Manda um evento do Pixel da Meta quando a tela abre (uma vez por tela).
 * Com `umaVezSo`, não repete nem recarregando a página neste aparelho
 * (o Purchase do obrigado: a Meta já junta pelo eventId, isso é só reforço).
 */
export default function EventoPixel({
  evento,
  dados,
  eventId,
  umaVezSo,
}: {
  evento: 'ViewContent' | 'Purchase'
  dados: Record<string, unknown>
  eventId?: string
  umaVezSo?: string
}) {
  useEffect(() => {
    if (umaVezSo) {
      try {
        const chave = `pixel:${umaVezSo}`
        if (localStorage.getItem(chave)) return
        localStorage.setItem(chave, '1')
      } catch {
        // sem localStorage (aba anônima): manda assim mesmo, a Meta deduplica pelo eventId
      }
    }
    rastrearEvento(evento, dados, eventId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
