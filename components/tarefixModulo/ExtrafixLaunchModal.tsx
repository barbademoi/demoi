'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useFilaDePopups } from '@/lib/popups/fila'
import { deveOfertarExtrafix } from '@/app/dashboard/tarefix/actions'
import { IconeExtrafix } from '@/components/extrafix/Logo'
import { podeMostrarPopupExtrafix, type EstadoPopup } from '@/lib/tarefix/extrafixPopup'

/**
 * POPUP DO LANÇAMENTO DO EXTRAFIX (dashboard do BarberMeta).
 *
 * O mesmo popup que vende o Tarefix, com o ícone e o texto do Extrafix.
 * "Fazer a conta" abre a calculadora (/extra?o=popup) em nova aba.
 * Frequência: no máximo 1 vez por dia e 3 vezes no total; para de vez depois
 * do primeiro clique. Some sozinho depois do fechamento (07/12, 23h59).
 * Enquanto ele existe, o popup do Tarefix espera. `?popup=extrafix` força.
 * Mede popup_visto e popup_clicou na tabela da calculadora (calc_eventos).
 */
const CHAVE = 'barbermeta:extrafix-popup'

type Estado = EstadoPopup

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

function ler(): Estado {
  try {
    const e = JSON.parse(window.localStorage.getItem(CHAVE) ?? '{}') as Partial<Estado>
    return { vezes: Number(e.vezes) || 0, dia: String(e.dia ?? ''), clicou: e.clicou === true }
  } catch {
    return { vezes: 0, dia: '', clicou: false }
  }
}

function gravar(e: Estado) {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(e))
  } catch {
    /* storage bloqueado: segue */
  }
}

function medir(evento: 'popup_visto' | 'popup_clicou') {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !chave) return
  try {
    fetch(`${url}/rest/v1/calc_eventos`, {
      method: 'POST',
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ evento, origem: 'popup' }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* medir nunca atrapalha */
  }
}

export default function ExtrafixLaunchModal() {
  const pathname = usePathname()
  const [forcar, setForcar] = useState(false)
  const [quer, setQuer] = useState(false)
  const [aberto, setAberto] = useState(false)
  const fecharRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    setForcar(new URLSearchParams(window.location.search).get('popup') === 'extrafix')
  }, [pathname])

  useEffect(() => {
    if (pathname !== '/dashboard') return
    if (!forcar && !podeMostrarPopupExtrafix(ler(), hojeSP(), Date.now())) return
    let cancel = false
    ;(async () => {
      try {
        if ((forcar || (await deveOfertarExtrafix())) && !cancel) setQuer(true)
      } catch {
        /* sem popup se não deu para conferir */
      }
    })()
    return () => {
      cancel = true
    }
  }, [pathname, forcar])

  const { minhaVez, abrir, fechar: liberarFila } = useFilaDePopups('extrafix-lancamento', quer)

  useEffect(() => {
    if (!minhaVez || aberto) return
    const t = window.setTimeout(() => {
      if (!forcar) {
        const e = ler()
        gravar({ ...e, vezes: e.vezes + 1, dia: hojeSP() })
      }
      if (!forcar) medir('popup_visto')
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

  function clicou() {
    if (!forcar) {
      gravar({ ...ler(), clicou: true })
      medir('popup_clicou')
    }
    sair()
  }

  if (!aberto) return null

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="popup-extrafix-titulo" onClick={sair}>
      <div className="relative w-full overflow-hidden rounded-t-3xl border border-[#39FF14]/30 bg-[#0B0B0C] shadow-[0_-18px_50px_rgba(0,0,0,.5)] sm:max-w-md sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20 sm:hidden" aria-hidden />
        <button
          ref={fecharRef}
          type="button"
          onClick={sair}
          aria-label="Fechar"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 transition hover:bg-black/70 hover:text-white"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>

        <div className="bg-[radial-gradient(circle_at_top_right,rgba(57,255,20,0.22),transparent_60%)] p-6 pb-5 sm:p-7">
          <div className="flex items-center gap-3">
            <IconeExtrafix tamanho={48} />
            <span className="text-xl font-extrabold tracking-[-0.03em] text-white">
              e<span className="text-[#39FF14]">x</span>trafix
            </span>
          </div>
          <h2 id="popup-extrafix-titulo" className="mt-5 text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[26px]">
            Seu time vende extra todo dia ou só quando lembra?
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-white/75">Faz a conta em 30 segundos e vê quanto a sua barbearia deixa na mesa.</p>
        </div>

        <div className="border-t border-white/10 px-6 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 sm:px-7">
          <a
            href="/extra?o=popup"
            target="_blank"
            rel="noopener"
            onClick={clicou}
            className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#39FF14] px-4 text-base font-extrabold text-[#0B0B0C] shadow-[0_12px_30px_rgba(57,255,20,.25)] transition hover:brightness-105 active:scale-[.99]"
          >
            Fazer a conta
          </a>
          <button type="button" onClick={sair} className="mt-2 min-h-[44px] w-full text-sm font-bold text-white/50 transition hover:text-white/80">
            Agora não
          </button>
        </div>
      </div>
    </div>
  )
}
