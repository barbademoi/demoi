'use client'

import { useEffect } from 'react'
import { abertoComoApp, marcarAppExtrafix } from '@/lib/tarefix/appDoAparelho'

/** Aberto pela tela inicial: marca este app como Extrafix e segue para o login/painel. */
export function AbrirApp() {
  useEffect(() => {
    if (!abertoComoApp()) return
    marcarAppExtrafix()
    window.location.replace('/extrafix/entrar?app=extrafix')
  }, [])
  return null
}
