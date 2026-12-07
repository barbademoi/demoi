'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PRECO_UNIDADE, reaisUnidade } from '@/lib/tarefix/unidades'

const CHAVE = 'tf-cartao-unidade-fechado'
/** "Agora não" esconde por 30 dias. */
const ESCONDE_MS = 30 * 24 * 60 * 60 * 1000
/** Só na tela inicial (Hoje do Tarefix e Hoje do Extrafix). */
const INICIO = ['/tarefix/painel', '/tarefix/painel/vendas']

/** Ícone de duas barbearias (a de trás é a unidade nova). */
export function IconeUnidades({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 21V10l5-4 5 4v11" />
      <path d="M6 21v-5h4v5" />
      <path d="M13 21h8V9l-4-3-2.5 2" />
      <path d="M16 13h2M16 17h2" />
    </svg>
  )
}

/**
 * Convite na tela inicial para quem tem uma barbearia só: dá para adicionar
 * outra no mesmo login (cada uma com a sua equipe). "Agora não" some por 30 dias.
 */
export function CartaoNovaUnidade({ mostrar, app, paginas = INICIO }: { mostrar: boolean; app: 'tarefix' | 'extrafix'; paginas?: string[] }) {
  const pathname = usePathname() ?? ''
  const [visivel, setVisivel] = useState(false)

  useEffect(() => {
    if (!mostrar) return
    try {
      const fechado = Number(window.localStorage.getItem(CHAVE) || 0)
      setVisivel(!fechado || Date.now() - fechado > ESCONDE_MS)
    } catch {
      setVisivel(true)
    }
  }, [mostrar])

  if (!mostrar || !visivel || !paginas.includes(pathname)) return null

  function fechar() {
    setVisivel(false)
    try {
      window.localStorage.setItem(CHAVE, String(Date.now()))
    } catch {
      // sem armazenamento: some só nesta visita
    }
  }

  return (
    <section className="tf-cartao mb-5 overflow-hidden" aria-label="Adicionar outra barbearia">
      <div className="flex gap-4 p-5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-tf-marca-clara text-tf-marca-texto">
          <IconeUnidades className="h-7 w-7" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-tf-marca-texto">Unidades</p>
          <h2 className="mt-0.5 text-lg font-extrabold leading-tight">Tem outra barbearia?</h2>
          <p className="mt-1 text-sm leading-relaxed text-tf-suave">
            Adicione como unidade, no mesmo login. Cada uma com a sua equipe e {app === 'extrafix' ? 'as suas vendas' : 'as suas tarefas'}, e você troca entre elas
            tocando no nome lá em cima.
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-tf-borda p-3 sm:flex-row">
        <Link href="/tarefix/painel/unidades?nova=1" className="tf-botao flex-1">
          + Adicionar unidade · {reaisUnidade(PRECO_UNIDADE.app)}/ano
        </Link>
        <button type="button" onClick={fechar} className="min-h-[44px] rounded-xl px-4 text-sm font-bold text-tf-suave hover:bg-tf-marca-clara/60">
          Agora não
        </button>
      </div>
    </section>
  )
}
