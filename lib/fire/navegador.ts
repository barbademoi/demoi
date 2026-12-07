'use client'

/**
 * Demôi Fire · o lado do navegador dos avisos.
 *
 * Registra /fire/sw.js (escopo /admin/vendas) e cria a inscrição do Fire,
 * separada da do BarberMeta (/sw.js). Não usa `serviceWorker.ready`: ele
 * resolve com o worker que controla a página, que pode ser o do BarberMeta.
 */

import { abertoComoApp, ehIOS, type EstadoPush, type InscricaoCriada } from '@/lib/push/navegador'
import { MARCA_FIRE, ondeEstou, veioDoAtalhoFire, type OndeEstou } from './app'

const SCRIPT = '/fire/sw.js'
const ESCOPO = '/admin/vendas'

function lerMarca(): boolean {
  try {
    return window.localStorage.getItem(MARCA_FIRE) === '1'
  } catch {
    return false
  }
}

/** Marca este app como o Demôi Fire quando ele abre pelo ícone (?app=fire) e limpa a URL. */
export function marcarSeVeioDoAtalho(): void {
  if (typeof window === 'undefined') return
  if (!veioDoAtalhoFire(window.location.search)) return
  try {
    window.localStorage.setItem(MARCA_FIRE, '1')
  } catch {
    // sem armazenamento (aba anônima): segue sem a marca
  }
  try {
    const url = new URL(window.location.href)
    url.searchParams.delete('app')
    window.history.replaceState(window.history.state, '', url.pathname + (url.search || '') + url.hash)
  } catch {
    // tanto faz: a marca já foi gravada
  }
}

export function ondeEstouAgora(): OndeEstou {
  if (typeof window === 'undefined') return 'navegador'
  return ondeEstou({ comoApp: abertoComoApp(), ios: ehIOS(), marca: lerMarca() })
}

function ehDoFire(reg: ServiceWorkerRegistration | undefined | null): reg is ServiceWorkerRegistration {
  const w = reg?.active ?? reg?.waiting ?? reg?.installing
  return !!w && w.scriptURL.endsWith(SCRIPT)
}

async function registroDoFire(): Promise<ServiceWorkerRegistration | null> {
  for (const lugar of [ESCOPO, '/fire/']) {
    try {
      const reg = await navigator.serviceWorker.getRegistration(lugar)
      if (ehDoFire(reg)) return reg
    } catch {
      // segue
    }
  }
  return null
}

function temAPI(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

export async function estadoFire(): Promise<EstadoPush> {
  const onde = ondeEstouAgora()
  if (onde === 'safari-ios' || onde === 'outro-app') return 'precisa-instalar'
  if (!temAPI()) return 'sem-suporte'
  if (Notification.permission === 'denied') return 'bloqueado'
  if (Notification.permission === 'granted') {
    const reg = await registroDoFire()
    const ins = await reg?.pushManager.getSubscription().catch(() => null)
    if (ins) return 'ativo'
  }
  return 'pode-ativar'
}

/** Espera o worker ficar ativo (até 10 s). */
function esperarAtivo(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return Promise.resolve()
  return new Promise((resolver) => {
    const w = reg.installing ?? reg.waiting
    const fim = setTimeout(resolver, 10000)
    if (!w) { clearTimeout(fim); resolver(); return }
    w.addEventListener('statechange', () => {
      if (w.state === 'activated') { clearTimeout(fim); resolver() }
    })
  })
}

async function registrar(): Promise<ServiceWorkerRegistration> {
  try {
    return await navigator.serviceWorker.register(SCRIPT, { scope: ESCOPO })
  } catch {
    // sem o cabeçalho Service-Worker-Allowed: o escopo padrão (/fire/) também recebe push
    return navigator.serviceWorker.register(SCRIPT)
  }
}

function chaveParaBytes(base64: string): Uint8Array {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4)
  const b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/')
  const cru = window.atob(b64)
  const bytes = new Uint8Array(cru.length)
  for (let i = 0; i < cru.length; i++) bytes[i] = cru.charCodeAt(i)
  return bytes
}

export type ResultadoFire = { ok: true; inscricao: InscricaoCriada } | { ok: false; estado: EstadoPush; erro?: string }

/** Pede a permissão e cria a inscrição do Fire. Chamar a partir de um toque. */
export async function ativarFire(chavePublica: string): Promise<ResultadoFire> {
  const estado = await estadoFire()
  if (estado === 'sem-suporte' || estado === 'precisa-instalar' || estado === 'bloqueado') return { ok: false, estado }
  if (!chavePublica) return { ok: false, estado: 'sem-suporte', erro: 'Os avisos ainda não estão prontos no servidor.' }
  try {
    const permissao = await Notification.requestPermission()
    if (permissao !== 'granted') return { ok: false, estado: permissao === 'denied' ? 'bloqueado' : 'pode-ativar' }
    const reg = (await registroDoFire()) ?? (await registrar())
    await esperarAtivo(reg)
    const existente = await reg.pushManager.getSubscription()
    const inscricao = existente ?? await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: chaveParaBytes(chavePublica) as unknown as BufferSource,
    })
    const json = inscricao.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, estado: 'sem-suporte', erro: 'O aparelho devolveu uma inscrição incompleta.' }
    }
    return { ok: true, inscricao: { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, userAgent: navigator.userAgent } }
  } catch (e) {
    console.error('[fire] erro ao ligar avisos:', e)
    return { ok: false, estado: 'pode-ativar', erro: 'Não deu para ligar agora. Tente de novo.' }
  }
}

/** O endpoint da inscrição do Fire neste aparelho (para testar ou desligar). */
export async function endpointDoFire(): Promise<string | null> {
  const reg = await registroDoFire()
  const ins = await reg?.pushManager.getSubscription().catch(() => null)
  return ins?.endpoint ?? null
}

export async function desligarFireAqui(): Promise<string | null> {
  const reg = await registroDoFire()
  const ins = await reg?.pushManager.getSubscription().catch(() => null)
  if (!ins) return null
  const endpoint = ins.endpoint
  await ins.unsubscribe().catch(() => false)
  return endpoint
}
