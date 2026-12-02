'use client'

import { useEffect } from 'react'
import { abertoComoApp, aberturaPelaTelaInicial, marcarAppExtrafix } from '@/lib/tarefix/appDoAparelho'

/** Aberto pela tela inicial: marca este app como Extrafix e segue para o login/painel. */
export function AbrirApp() {
  useEffect(() => {
    if (!abertoComoApp()) return
    // só o app Extrafix abre direto aqui; vindo de um link de dentro do app Tarefix, não marca
    if (!aberturaPelaTelaInicial()) return
    marcarAppExtrafix()
    window.location.replace('/extrafix/entrar?app=extrafix')
  }, [])
  return null
}
