'use client'

import { useEffect } from 'react'
import { chaveParaBytes } from '@/components/tarefix/AtivarNotificacoes'
import { ativarPushDono, chavePushDono } from '@/app/tarefix/painel/acoesPush'
import { appDoAparelho } from '@/lib/tarefix/appDoAparelho'

/**
 * Toda vez que o dono abre o painel com as notificações já permitidas,
 * confere a inscrição deste celular e manda de novo para o servidor.
 * O iPhone às vezes troca a inscrição sozinho (ou ela fica com um link de
 * colaborador/mentorado aberto no mesmo celular); assim o dono não para de
 * receber os avisos sem perceber. Não pede permissão: só age se já estiver ok.
 */
export function SincronizarPushDono() {
  useEffect(() => {
    let cancelado = false
    const app = appDoAparelho() // grava o ?app=extrafix mesmo sem permissão ainda
    ;(async () => {
      try {
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return
        if (Notification.permission !== 'granted') return
        const reg = await navigator.serviceWorker.register('/tarefix/sw.js', { scope: '/tarefix/' })
        await navigator.serviceWorker.ready
        let sub = await reg.pushManager.getSubscription()
        if (!sub) {
          const k = await chavePushDono()
          if (!k.ok || cancelado) return
          sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(k.chave) })
        }
        if (!cancelado) await ativarPushDono(sub.toJSON(), navigator.userAgent, app)
      } catch {
        /* sem suporte ou sem rede: tenta na próxima abertura */
      }
    })()
    return () => {
      cancelado = true
    }
  }, [])
  return null
}
