'use client'

import { useEffect, useState } from 'react'
import { chaveParaBytes } from '@/components/tarefix/AtivarNotificacoes'
import { useNomeDoApp } from '@/components/tarefix/useNomeDoApp'
import { ativarPushDono, chavePushDono, desativarPushDono, testarEsteAparelho } from '@/app/tarefix/painel/acoesPush'
import { appDoAparelho } from '@/lib/tarefix/appDoAparelho'
import type { SituacaoAvisos } from '@/lib/tarefix/saudeAvisos'

type Props = {
  situacao: Exclude<SituacaoAvisos, { tipo: 'ok' }>
  /** o que o dono deixa de saber: "cada venda da equipe", "as tarefas da equipe"... */
  doQue: string
}

type Tela = 'carregando' | 'escondido' | 'instalar' | 'bloqueado' | 'ligar' | 'pronto'

const PAUSA = 'tarefix:faixa-avisos-ate'
const PAUSA_MS = 3 * 24 * 60 * 60_000

const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function pausado(): boolean {
  try {
    return Number(window.localStorage.getItem(PAUSA) ?? 0) > Date.now()
  } catch {
    return false
  }
}

/**
 * Faixa no topo do painel quando o dono não recebe os avisos no celular:
 * nunca ligou, ou ligou e o celular parou de mostrar. O botão inscreve este
 * celular de novo e manda um aviso de teste. "Agora não" esconde por 3 dias.
 */
export function AvisoAvisosDono({ situacao, doQue }: Props) {
  const nomeApp = useNomeDoApp()
  const [tela, setTela] = useState<Tela>('carregando')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const mudo = situacao.tipo === 'mudo'

  useEffect(() => {
    ;(async () => {
      if (pausado()) return setTela('escondido')
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
      const instalado = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        // iPhone fora da tela de início: explica como instalar; navegador sem suporte: não incomoda
        return setTela(ios && !instalado ? 'instalar' : 'escondido')
      }
      if (Notification.permission === 'denied') return setTela('bloqueado')
      if (!mudo && Notification.permission === 'granted') {
        // já permitido aqui: o SincronizarPushDono grava a inscrição agora mesmo
        try {
          const reg = await navigator.serviceWorker.getRegistration('/tarefix/')
          if (await reg?.pushManager.getSubscription()) return setTela('escondido')
        } catch {
          /* segue para o botão */
        }
      }
      setTela('ligar')
    })()
  }, [mudo])

  function agoraNao() {
    try {
      window.localStorage.setItem(PAUSA, String(Date.now() + PAUSA_MS))
    } catch {
      /* sem memória: só esconde agora */
    }
    setTela('escondido')
  }

  async function ligar() {
    setErro(null)
    setOcupado(true)
    try {
      const permissao = await Notification.requestPermission()
      if (permissao !== 'granted') {
        setTela(permissao === 'denied' ? 'bloqueado' : 'ligar')
        return
      }
      const reg = await navigator.serviceWorker.register('/tarefix/sw.js', { scope: '/tarefix/' })
      await navigator.serviceWorker.ready
      let sub = await reg.pushManager.getSubscription()
      // parou de mostrar: troca a inscrição deste celular por uma nova
      const antiga = mudo && sub ? sub.endpoint : null
      if (antiga && sub) {
        await sub.unsubscribe().catch(() => false)
        sub = null
      }
      if (!sub) {
        const chave = await chavePushDono()
        if (!chave.ok) throw new Error(chave.erro)
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(chave.chave) })
      }
      const r = await ativarPushDono(sub.toJSON(), navigator.userAgent, appDoAparelho())
      if (!r.ok) throw new Error(r.erro)
      if (antiga && antiga !== sub.endpoint) await desativarPushDono(antiga).catch(() => null)
      const t = await testarEsteAparelho(sub.endpoint)
      if (!t.ok) throw new Error(t.erro)
      setTela('pronto')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ligar neste celular. Tente de novo.')
    } finally {
      setOcupado(false)
    }
  }

  if (tela === 'carregando' || tela === 'escondido') return null

  if (tela === 'pronto') {
    return (
      <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
        <p>
          <b>Pronto!</b> Mandamos um aviso de teste para este celular. Se ele apareceu, você volta a saber na hora de {doQue}.
        </p>
        <button type="button" onClick={() => setTela('escondido')} className="min-h-[44px] shrink-0 px-1 font-bold text-tf-marca-texto underline">
          Fechar
        </button>
      </div>
    )
  }

  const titulo = mudo ? 'Seu celular parou de mostrar os avisos' : 'Você ainda não recebe os avisos no celular'
  const resumo =
    situacao.tipo === 'mudo'
      ? `Desde ${quando.format(new Date(situacao.desde))}, os avisos não aparecem neste celular (${situacao.perdidos} só nos últimos 7 dias). Você deixou de saber na hora de ${doQue}.`
      : `Ligue os avisos para saber na hora de ${doQue}, mesmo com o app fechado.`

  return (
    <div className="mb-4 space-y-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm" role="status">
      <div>
        <p className="font-extrabold text-tf-texto">🔔 {titulo}</p>
        <p className="mt-1 text-tf-texto">{resumo}</p>
      </div>

      {tela === 'instalar' ? (
        <p className="text-tf-texto">
          No iPhone, os avisos só funcionam com o {nomeApp} na tela de início: toque em <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>, abra pelo ícone novo e toque no botão que vai aparecer aqui.
        </p>
      ) : tela === 'bloqueado' ? (
        <p className="text-tf-texto">
          As notificações estão bloqueadas neste celular. No iPhone: <b>Ajustes → Notificações → {nomeApp}</b> e ligue <b>Permitir Notificações</b>. No Android: nas configurações do Chrome, em <b>Notificações</b>, libere o site. Depois abra o app de novo.
        </p>
      ) : (
        <>
          {mudo && (
            <ol className="list-decimal space-y-1 pl-5 text-tf-texto">
              <li>Abra o {nomeApp} sempre pelo ícone da tela de início.</li>
              <li>
                No iPhone, confira em <b>Ajustes → Notificações → {nomeApp}</b> se <b>Permitir Notificações</b> está ligado.
              </li>
              <li>Toque no botão abaixo neste celular.</li>
            </ol>
          )}
          <button type="button" className="tf-botao w-full" disabled={ocupado} onClick={ligar}>
            {ocupado ? 'Ligando…' : mudo ? 'Ligar de novo neste celular' : 'Ligar os avisos neste celular'}
          </button>
        </>
      )}

      {erro && <p className="font-bold text-tf-texto">{erro}</p>}
      <button type="button" onClick={agoraNao} className="min-h-[44px] w-full text-center text-sm font-semibold text-tf-suave underline">
        Agora não
      </button>
    </div>
  )
}
