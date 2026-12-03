'use client'

import { useEffect, useState } from 'react'

/**
 * Nome do app desta tela, pelo que a página anuncia para a tela inicial
 * (apple-mobile-web-app-title): "Extrafix" no app de vendas (conta só
 * Extrafix, barbeiro só de vendas, /extrafix/app) e "Tarefix" no resto.
 */
export function useNomeDoApp(): 'Extrafix' | 'Tarefix' {
  const [nome, setNome] = useState<'Extrafix' | 'Tarefix'>('Tarefix')
  useEffect(() => {
    const t = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content') ?? ''
    if (/extrafix/i.test(t) || /extrafix/i.test(document.title)) setNome('Extrafix')
  }, [])
  return nome
}
