'use client'

import { useCallback, useEffect, useRef } from 'react'

const MSG = 'tarefix:msg-depois-de-atualizar'

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

/** A versão no ar mudou desde que esta tela abriu? */
async function mudou(versao: string): Promise<boolean> {
  try {
    const r = await fetch('/tarefix/api/versao', { cache: 'no-store' })
    if (!r.ok) return false
    const { v } = (await r.json()) as { v?: string }
    return Boolean(v && v !== versao)
  } catch {
    return false
  }
}

function recarregar(mensagem?: string) {
  try {
    if (mensagem) window.sessionStorage.setItem(MSG, mensagem)
  } catch {
    /* sem memória: só recarrega */
  }
  window.location.reload()
}

/**
 * Tela aberta há muito tempo (app no fundo desde ontem) + deploy novo = botões
 * que falham. Confere a versão ao voltar para o app e de 5 em 5 minutos; se
 * mudou, recarrega (quando a pessoa não está no meio de uma ação).
 * `depoisDeFalhar`: chame quando uma ação falhar; se a versão mudou, recarrega
 * e devolve true (a mensagem aparece depois de recarregar).
 */
export function useVersaoNova(versao: string | undefined, ocupado: boolean, aoMensagem: (t: string) => void, diaDaTela?: string) {
  const ocupadoRef = useRef(ocupado)
  ocupadoRef.current = ocupado

  useEffect(() => {
    try {
      const m = window.sessionStorage.getItem(MSG)
      if (m) {
        window.sessionStorage.removeItem(MSG)
        aoMensagem(m)
      }
    } catch {
      /* segue */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!versao) return
    let parado = false
    const conferir = async () => {
      if (parado || ocupadoRef.current || document.visibilityState !== 'visible') return
      // o dia virou com a tela aberta (ontem ainda aparecia como "hoje")
      if (diaDaTela && hojeSP() !== diaDaTela) return recarregar()
      if (await mudou(versao)) recarregar()
    }
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void conferir()
    }
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    const t = window.setInterval(conferir, 5 * 60_000)
    return () => {
      parado = true
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
      window.clearInterval(t)
    }
  }, [versao, diaDaTela])

  return useCallback(
    async (mensagem: string): Promise<boolean> => {
      if (!versao || !(await mudou(versao))) return false
      recarregar(mensagem)
      return true
    },
    [versao]
  )
}
