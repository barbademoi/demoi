'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useFilaDePopups } from '@/lib/popups/fila'
import { lerAgora } from '@/lib/tarefix/extrafixLancamento'
import { Logo } from '@/components/tarefix/Logo'
import { IconeApp } from './IconeApp'
import { gravarLocal, lerLocal, medirOferta, useMeusApps } from './cliente'
import {
  appsQueFaltam,
  escolherOferta,
  lerEstadoOfertas,
  linkConhecer,
  marcarClique,
  marcarVisto,
  ordemDeOferta,
  origemDaMedicao,
  textoDaOferta,
  type AppId,
  type AppsDaConta,
} from '@/lib/apps/regras'

/**
 * POPUP DE OFERTA CRUZADA, igual em todos os apps: oferece o que a conta
 * ainda não tem. No máximo 1 por dia, cada app até 3 vezes, e some de vez
 * depois do clique (ou da compra, porque aí a conta passa a ter o app).
 * Enquanto as vendas do lançamento do Extrafix estão abertas, só ele aparece,
 * a cada 2 horas, com o texto do lançamento (regras.ts). `?popup=apps` força (ou `?popup=extrafix|tarefix|barbermeta`);
 * `?agora=` simula a hora. Mede oferta_vista e oferta_clicou (calc_eventos).
 */
const CHAVE = 'apps:ofertas-v1'
/** O popup antigo do Extrafix: se ele já apareceu hoje, o novo espera amanhã. */
const CHAVE_ANTIGA = 'barbermeta:extrafix-popup-v2'
const FORCAVEIS: AppId[] = ['extrafix', 'tarefix', 'barbermeta']

const hojeSP = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())

const TEMA: Record<AppId, { caixa: string; brilho: string; botao: string; marca: ReactNode }> = {
  extrafix: {
    caixa: 'border-[#39FF14]/30 bg-[#0B0B0C]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(57,255,20,0.22),transparent_60%)]',
    botao: 'bg-[#39FF14] text-[#0B0B0C] shadow-[0_12px_30px_rgba(57,255,20,.25)]',
    marca: (
      <span className="text-xl font-extrabold tracking-[-0.03em] text-white">
        e<span className="text-[#39FF14]">x</span>trafix
      </span>
    ),
  },
  tarefix: {
    caixa: 'border-[#7C63FF]/40 bg-[#110D26]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(124,99,255,0.32),transparent_60%)]',
    botao: 'bg-[#6E56FF] text-white shadow-[0_12px_30px_rgba(110,86,255,.3)]',
    marca: <Logo className="text-2xl" claro />,
  },
  barbermeta: {
    caixa: 'border-[#F4B942]/35 bg-[#07111F]',
    brilho: 'bg-[radial-gradient(circle_at_top_right,rgba(244,185,66,0.24),transparent_60%)]',
    botao: 'bg-[#F4B942] text-[#101828] shadow-[0_12px_30px_rgba(244,185,66,.22)]',
    marca: (
      <span className="text-xl font-bold tracking-[-0.02em] text-white">
        Barber<span className="text-[#F4B942]">Meta</span>
      </span>
    ),
  },
}

export default function OfertaAppsPopup({ onde, paginas, tem }: { onde: AppId; paginas: string[]; tem?: AppsDaConta | null }) {
  const pathname = usePathname() ?? ''
  const daConta = useMeusApps(tem === undefined)
  const apps = tem === undefined ? daConta : tem
  const [forcar, setForcar] = useState<AppId | 'apps' | null>(null)
  const [agora, setAgora] = useState<Date | null>(null)
  const [oferta, setOferta] = useState<AppId | null>(null)
  const [aberto, setAberto] = useState(false)
  const fecharRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    const p = qs.get('popup') as AppId | 'apps' | null
    setForcar(p === 'apps' || (p && FORCAVEIS.includes(p as AppId)) ? p : null)
    setAgora(lerAgora(qs.get('agora')) ?? new Date())
  }, [pathname])

  useEffect(() => {
    // "/dashboard/*" vale para todas as telas abaixo de /dashboard
    const naPagina = paginas.some((p) => (p.endsWith('/*') ? pathname.startsWith(p.slice(0, -1)) : p === pathname))
    if (aberto || !apps || !agora || !naPagina) return
    const hoje = hojeSP()
    let app: AppId | null
    if (forcar) {
      app = forcar === 'apps' ? appsQueFaltam(apps, onde, agora.getTime())[0] ?? ordemDeOferta(onde, agora.getTime())[0] : forcar
    } else {
      const estado = lerEstadoOfertas(lerLocal(CHAVE, null))
      const antigo = lerLocal<{ dia?: string }>(CHAVE_ANTIGA, {})
      app = escolherOferta(apps, onde, antigo.dia === hoje ? { ...estado, dia: hoje } : estado, hoje, agora.getTime())
    }
    setOferta(app)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, agora, pathname, forcar])

  const { minhaVez, abrir, fechar: liberarFila } = useFilaDePopups('oferta-apps', oferta !== null)

  useEffect(() => {
    if (!minhaVez || aberto || !oferta) return
    const t = window.setTimeout(() => {
      if (!forcar) {
        gravarLocal(CHAVE, marcarVisto(lerEstadoOfertas(lerLocal(CHAVE, null)), oferta, hojeSP(), agora?.getTime() ?? Date.now()))
        medirOferta('oferta_vista', origemDaMedicao('popup', onde, oferta))
      }
      setAberto(true)
      abrir()
    }, 900)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minhaVez, aberto, oferta])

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
    setOferta(null)
    liberarFila()
  }

  if (!aberto || !oferta || !apps || !agora) return null
  const t = textoDaOferta(oferta, onde, agora)
  const tema = TEMA[oferta]
  let href = linkConhecer(oferta, apps, 'popup', onde, agora.getTime())
  // o ?agora= de teste segue para a página de compra do Extrafix
  const qsAgora = new URLSearchParams(window.location.search).get('agora')
  if (qsAgora && oferta === 'extrafix') href += `&agora=${encodeURIComponent(qsAgora)}`

  function clicou() {
    if (!forcar && oferta) {
      gravarLocal(CHAVE, marcarClique(lerEstadoOfertas(lerLocal(CHAVE, null)), oferta))
      medirOferta('oferta_clicou', origemDaMedicao('popup', onde, oferta))
    }
    sair()
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="oferta-apps-titulo" onClick={sair}>
      <div className={`relative w-full overflow-hidden rounded-t-3xl border shadow-[0_-18px_50px_rgba(0,0,0,.5)] sm:max-w-md sm:rounded-3xl ${tema.caixa}`} onClick={(e) => e.stopPropagation()}>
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

        <div className={`p-6 pb-5 sm:p-7 ${tema.brilho}`}>
          <div className="flex items-center gap-3">
            <IconeApp app={oferta} tamanho={48} />
            {tema.marca}
          </div>
          <h2 id="oferta-apps-titulo" className="mt-5 text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[26px]">
            {t.titulo.replace(/R\$ /g, 'R$ ')}
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-white/75">{t.texto.replace(/R\$ /g, 'R$ ')}</p>
          <p className="mt-3 text-[13px] text-white/45">Com o mesmo login que você já usa.</p>
        </div>

        <div className="border-t border-white/10 px-6 pb-[calc(16px+env(safe-area-inset-bottom))] pt-4 sm:px-7">
          <a href={href} onClick={clicou} className={`flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-base font-extrabold transition hover:brightness-105 active:scale-[.99] ${tema.botao}`}>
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
