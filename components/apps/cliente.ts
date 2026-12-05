'use client'

import { useEffect, useState } from 'react'
import { meusApps } from '@/lib/apps/acoes'
import type { AppsDaConta } from '@/lib/apps/regras'

/**
 * Lado do navegador dos apps da conta: o que a conta tem (com cache curto,
 * para o menu e o card da mesma tela não consultarem duas vezes) e a medição
 * das ofertas (tabela calc_eventos, só inserção, sem dado pessoal).
 */
let cache: { em: number; valor: AppsDaConta | null } | null = null
let emAndamento: Promise<AppsDaConta | null> | null = null
const VALIDADE_MS = 60_000

function carregar(): Promise<AppsDaConta | null> {
  if (cache && Date.now() - cache.em < VALIDADE_MS) return Promise.resolve(cache.valor)
  if (!emAndamento) {
    emAndamento = meusApps()
      .catch(() => null)
      .then((valor) => {
        cache = { em: Date.now(), valor }
        emAndamento = null
        return valor
      })
  }
  return emAndamento
}

/** O que a conta logada tem. `ativo = false` não consulta (quando o servidor já mandou). */
export function useMeusApps(ativo = true): AppsDaConta | null {
  const [apps, setApps] = useState<AppsDaConta | null>(null)
  useEffect(() => {
    if (!ativo) return
    let cancel = false
    carregar().then((v) => {
      if (!cancel) setApps(v)
    })
    return () => {
      cancel = true
    }
  }, [ativo])
  return apps
}

export type EventoOferta = 'oferta_vista' | 'oferta_clicou' | 'oferta_fechou'

export function medirOferta(evento: EventoOferta, origem: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !chave) return
  try {
    fetch(`${url}/rest/v1/calc_eventos`, {
      method: 'POST',
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ evento, origem: origem.slice(0, 40) }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* medir nunca atrapalha */
  }
}

export function lerLocal<T>(chave: string, padrao: T): T {
  try {
    const v = window.localStorage.getItem(chave)
    return v ? (JSON.parse(v) as T) : padrao
  } catch {
    return padrao
  }
}

export function gravarLocal(chave: string, valor: unknown) {
  try {
    window.localStorage.setItem(chave, JSON.stringify(valor))
  } catch {
    /* storage bloqueado: segue */
  }
}
