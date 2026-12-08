'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useFilaDePopups } from '@/lib/popups/fila'
import { IconeApp } from '@/components/apps/IconeApp'
import { estadoDepoimentoAcao } from '@/lib/depoimentos/acoes'
import { APPS_DEPOIMENTO, NOME, VAGAS, lerEstadoPopup, popupNaVez, popupVisto, type AppDepoimento } from '@/lib/depoimentos/regras'

/**
 * POPUP DO DEPOIMENTO PREMIADO, igual nos 3 apps. Aparece no primeiro acesso
 * e depois a cada 3 dias, até 5 vezes; some de vez depois do envio ou quando
 * as 10 vagas forem preenchidas. Entra na fila de popups (um por vez).
 * `?popup=depoimento` força.
 */
const CHAVE = 'depoimento:popup-v1'
const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

const TEMA: Record<AppDepoimento, { caixa: string; brilho: string; botao: string; destaque: string }> = {
  barbermeta: {
    caixa: 'border-[#F0B429]/35 bg-[#16120D]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(240,180,41,0.26),transparent_60%)]',
    botao: 'bg-[#F0B429] text-[#16120D] shadow-[0_12px_30px_rgba(240,180,41,.22)]',
    destaque: 'text-[#F0B429]',
  },
  tarefix: {
    caixa: 'border-[#7C63FF]/40 bg-[#110D26]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(124,99,255,0.32),transparent_60%)]',
    botao: 'bg-[#6E56FF] text-white shadow-[0_12px_30px_rgba(110,86,255,.3)]',
    destaque: 'text-[#A898FF]',
  },
  extrafix: {
    caixa: 'border-[#39FF14]/30 bg-[#0B0B0C]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(57,255,20,0.2),transparent_60%)]',
    botao: 'bg-[#39FF14] text-[#0B0B0C] shadow-[0_12px_30px_rgba(57,255,20,.25)]',
    destaque: 'text-[#39FF14]',
  },
}

function ler() {
  try {
    return lerEstadoPopup(JSON.parse(window.localStorage.getItem(CHAVE) ?? 'null'))
  } catch {
    return lerEstadoPopup(null)
  }
}
function gravar(e: ReturnType<typeof lerEstadoPopup>) {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(e))
  } catch {}
}

export default function DepoimentoPopup({ onde, paginas, href }: { onde: AppDepoimento; paginas: string[]; href: string }) {
  const pathname = usePathname() ?? ''
  const [quer, setQuer] = useState(false)
  const [aberto, setAberto] = useState(false)
  const forcado = useRef(false)
  const fecharRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const naPagina = paginas.some((p) => (p.endsWith('/*') ? pathname.startsWith(p.slice(0, -1)) : p === pathname))
    if (aberto || quer || !naPagina || pathname.startsWith(href)) return
    forcado.current = new URLSearchParams(window.location.search).get('popup') === 'depoimento'
    if (forcado.current) {
      setQuer(true)
      return
    }
    if (!popupNaVez(ler(), hojeSP())) return
    let vivo = true
    estadoDepoimentoAcao()
      .then((s) => {
        if (!vivo) return
        if (s.enviado) gravar({ ...ler(), enviado: true })
        // vagas preenchidas: para de perguntar ao servidor neste aparelho
        else if (s.logado && !s.aberto) gravar({ ...ler(), vezes: 99 })
        if (s.logado && s.aberto && !s.enviado) setQuer(true)
      })
      .catch(() => {})
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const { minhaVez, abrir, fechar: liberarFila } = useFilaDePopups('depoimento', quer)

  useEffect(() => {
    if (!minhaVez || aberto) return
    const t = window.setTimeout(() => {
      if (!forcado.current) gravar(popupVisto(ler(), hojeSP()))
      setAberto(true)
      abrir()
    }, 900)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minhaVez, aberto])

  useEffect(() => {
    if (!aberto) return
    fecharRef.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && sair()
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto])

  function sair() {
    setAberto(false)
    setQuer(false)
    liberarFila()
  }

  if (!aberto) return null
  const t = TEMA[onde]
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="depoimento-titulo" onClick={sair}>
      <div className={`relative w-full overflow-hidden rounded-t-3xl border shadow-[0_-18px_50px_rgba(0,0,0,.5)] sm:max-w-md sm:rounded-3xl ${t.caixa}`} onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden />
        <button
          ref={fecharRef}
          type="button"
          onClick={sair}
          aria-label="Fechar"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 transition hover:bg-black/70 hover:text-white"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>

        <div className={`p-6 pb-5 sm:p-7 ${t.brilho}`}>
          <p className={`text-xs font-extrabold uppercase tracking-[0.18em] ${t.destaque}`}>Depoimento premiado · {VAGAS} vagas</p>
          <h2 id="depoimento-titulo" className="mt-3 pr-10 text-[25px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[27px]">
            Ganhe 1 ano de qualquer app
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-white/75">
            Conte, com detalhes e números, como o {NOME[onde]} ajudou a sua barbearia. Os {VAGAS} melhores depoimentos ganham 1 ano de BarberMeta, Tarefix ou Extrafix. Você escolhe qual.
          </p>
          <div className="mt-4 flex items-center gap-2">
            {APPS_DEPOIMENTO.map((a) => (
              <IconeApp key={a} app={a} tamanho={40} />
            ))}
          </div>
          <p className="mt-4 text-[13px] text-white/50">Leva uns 10 minutos. Vale mais quem conta o antes e depois com números.</p>
        </div>

        <div className="border-t border-white/10 px-6 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 sm:px-7">
          <a href={href} onClick={sair} className={`flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-base font-extrabold transition hover:brightness-105 active:scale-[.99] ${t.botao}`}>
            Escrever meu depoimento
          </a>
          <button type="button" onClick={sair} className="mt-2 min-h-[44px] w-full text-sm font-bold text-white/50 transition hover:text-white/80">
            Agora não
          </button>
        </div>
      </div>
    </div>
  )
}
