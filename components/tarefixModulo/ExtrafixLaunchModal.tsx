'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useFilaDePopups } from '@/lib/popups/fila'
import { IconeExtrafix } from '@/components/extrafix/Logo'
import { lerAgora, momentoDoLancamento } from '@/lib/tarefix/extrafixLancamento'
import { podeMostrarPopupExtrafix, textoDoPopup, type EstadoPopup, type OndePopup } from '@/lib/tarefix/extrafixPopup'

/**
 * POPUP DO EXTRAFIX nos painéis do dono (BarberMeta e Tarefix).
 * - No máximo 1 vez por dia, com botão de fechar; quem clicou não vê mais na fase.
 * - Não aparece pra quem já tem o Extrafix (`ofertar` decide).
 * - Texto pela fase do lançamento; `?agora=` simula a hora, `?popup=extrafix` força.
 * - "Ver o Extrafix" abre /extrafix/comprar?o=popup-barbermeta (ou popup-tarefix).
 * Mede popup_visto e popup_clicou na tabela da calculadora (calc_eventos).
 */
const CHAVE = 'barbermeta:extrafix-popup-v2'

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

function ler(): EstadoPopup {
  try {
    const e = JSON.parse(window.localStorage.getItem(CHAVE) ?? '{}') as Partial<EstadoPopup>
    return { dia: String(e.dia ?? ''), clicouEm: String(e.clicouEm ?? '') }
  } catch {
    return { dia: '', clicouEm: '' }
  }
}

function gravar(e: EstadoPopup) {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify(e))
  } catch {
    /* storage bloqueado: segue */
  }
}

function medir(evento: 'popup_visto' | 'popup_clicou', origem: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !chave) return
  try {
    fetch(`${url}/rest/v1/calc_eventos`, {
      method: 'POST',
      headers: { apikey: chave, Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ evento, origem }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* medir nunca atrapalha */
  }
}

export default function ExtrafixLaunchModal({ onde = 'barbermeta', paginas = ['/dashboard'], ofertar }: { onde?: OndePopup; paginas?: string[]; ofertar: boolean | (() => Promise<boolean>) }) {
  const pathname = usePathname()
  const [forcar, setForcar] = useState(false)
  const [agora, setAgora] = useState<Date | null>(null)
  const [quer, setQuer] = useState(false)
  const [aberto, setAberto] = useState(false)
  const fecharRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    setForcar(qs.get('popup') === 'extrafix')
    setAgora(lerAgora(qs.get('agora')) ?? new Date())
  }, [pathname])

  useEffect(() => {
    if (!agora || !paginas.includes(pathname)) return
    if (!forcar && !podeMostrarPopupExtrafix(ler(), hojeSP(), agora)) return
    let cancel = false
    ;(async () => {
      try {
        const pode = forcar || (typeof ofertar === 'function' ? await ofertar() : ofertar)
        if (pode && !cancel) setQuer(true)
      } catch {
        /* sem popup se não deu para conferir */
      }
    })()
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, forcar, agora])

  const { minhaVez, abrir, fechar: liberarFila } = useFilaDePopups('extrafix-lancamento', quer)

  useEffect(() => {
    if (!minhaVez || aberto) return
    const t = window.setTimeout(() => {
      if (!forcar) {
        gravar({ ...ler(), dia: hojeSP() })
        medir('popup_visto', `popup-${onde}`)
      }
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

  if (!aberto || !agora) return null
  const momento = momentoDoLancamento(agora)
  const t = textoDoPopup(momento, onde)
  // o ?agora= de teste segue para a página de compra
  const qsAgora = new URLSearchParams(window.location.search).get('agora')
  const href = qsAgora && !t.novaAba ? `${t.href}&agora=${encodeURIComponent(qsAgora)}` : t.href

  function clicou() {
    if (!forcar) {
      gravar({ ...ler(), clicouEm: momento })
      medir('popup_clicou', `popup-${onde}`)
    }
    sair()
  }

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
            {t.titulo.replace(/R\$ /g, 'R$\u00a0')}
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-white/75">{t.texto.replace(/R\$ /g, 'R$\u00a0')}</p>
        </div>

        <div className="border-t border-white/10 px-6 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 sm:px-7">
          <a
            href={href}
            {...(t.novaAba ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            onClick={clicou}
            className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#39FF14] px-4 text-base font-extrabold text-[#0B0B0C] shadow-[0_12px_30px_rgba(57,255,20,.25)] transition hover:brightness-105 active:scale-[.99]"
          >
            {t.botao}
          </a>
          <button type="button" onClick={sair} className="mt-2 min-h-[44px] w-full text-sm font-bold text-white/50 transition hover:text-white/80">
            Agora não
          </button>
        </div>
      </div>
    </div>
  )
}
