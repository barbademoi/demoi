'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { IconeApp, Cadeado } from './IconeApp'
import { medirOferta, useMeusApps } from './cliente'
import {
  LINK_ABRIR,
  NOME_DO_APP,
  ORDEM_DOS_APPS,
  RESUMO_DO_APP,
  linkConhecer,
  origemDaMedicao,
  situacaoDoApp,
  type AppId,
  type AppsDaConta,
} from '@/lib/apps/regras'

/**
 * MEUS APPS: BarberMeta, Tarefix e Extrafix com o mesmo login.
 * O que a conta tem abre direto; o que não tem aparece com cadeado e leva
 * para conhecer (e comprar). `variante="lista"` vai no menu lateral;
 * `variante="botao"` é o ícone do topo no celular, que abre a lista.
 */
type Tema = 'bm' | 'tf'
type Props = { onde: AppId; tema: Tema; tem?: AppsDaConta | null; variante?: 'lista' | 'botao'; aoNavegar?: () => void }

const ESTILO: Record<Tema, { titulo: string; linha: string; aqui: string; suave: string; folha: string; botao: string }> = {
  bm: {
    titulo: 'px-4 pb-1 pt-1 font-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-text-muted',
    linha: 'flex items-center gap-3 rounded-xl px-4 py-2.5 font-sans text-sm text-text-muted transition-colors hover:bg-surface-2 hover:text-text',
    aqui: 'flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-2.5 font-sans text-sm font-semibold text-text',
    suave: 'text-text-muted',
    folha: 'bg-surface text-text border-border',
    botao: 'text-text-muted hover:text-text',
  },
  tf: {
    titulo: 'px-3 pb-1 text-xs font-extrabold uppercase tracking-[0.14em] text-tf-suave',
    linha: 'flex min-h-[48px] items-center gap-3 rounded-xl px-3 font-bold text-tf-texto transition hover:bg-tf-marca-clara/60',
    aqui: 'flex min-h-[48px] items-center gap-3 rounded-xl bg-tf-marca-clara px-3 font-bold text-tf-marca-texto',
    suave: 'text-tf-suave',
    folha: 'bg-tf-card text-tf-texto border-tf-borda',
    botao: 'text-tf-texto hover:bg-tf-marca-clara',
  },
}

/** No painel do Tarefix com os dois apps, a parte de vendas é o Extrafix. */
function ondeDeVerdade(onde: AppId, pathname: string, tem: AppsDaConta): AppId {
  if (onde === 'barbermeta' || !(tem.tarefix && tem.extrafix)) return onde
  return pathname.startsWith('/tarefix/painel/vendas') || pathname.startsWith('/tarefix/painel/plano-vendas') ? 'extrafix' : 'tarefix'
}

function Linhas({ onde, tema, tem, aoNavegar, comResumo = false }: { onde: AppId; tema: Tema; tem: AppsDaConta; aoNavegar?: () => void; comResumo?: boolean }) {
  const s = ESTILO[tema]
  // o menu do Tarefix é estreito: lá o "Conhecer"/"Abrir" vai embaixo do nome
  const embaixo = tema === 'tf' && !comResumo
  return (
    <ul className="space-y-1">
      {ORDEM_DOS_APPS.map((app) => {
        const sit = situacaoDoApp(app, tem, onde)
        const conteudo = (direita: React.ReactNode) => (
          <>
            <IconeApp app={app} tamanho={comResumo ? 36 : 26} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{NOME_DO_APP[app]}</span>
              {comResumo && <span className={`block truncate text-xs font-normal ${s.suave}`}>{RESUMO_DO_APP[app]}</span>}
              {embaixo && <span className="mt-0.5 block leading-none">{direita}</span>}
            </span>
            {!embaixo && direita}
          </>
        )
        if (sit === 'aqui')
          return (
            <li key={app} className={s.aqui} aria-current="page">
              {conteudo(<span className={`text-[11px] font-semibold ${s.suave}`}>aqui</span>)}
            </li>
          )
        const href = sit === 'tem' ? LINK_ABRIR[app] : sit === 'analise' ? '/dashboard/tarefix' : linkConhecer(app, tem, 'menu', onde)
        const direita =
          sit === 'tem' ? (
            <span className={`text-xs font-semibold ${s.suave}`}>Abrir ›</span>
          ) : sit === 'analise' ? (
            <span className={`text-xs font-semibold ${s.suave}`}>Em análise</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B8892B]">
              <Cadeado />
              Conhecer
            </span>
          )
        return (
          <li key={app}>
            {/* <a> e não <Link>: cada app tem o próprio layout, manifesto e ícone */}
            <a
              href={href}
              className={s.linha}
              onClick={() => {
                if (sit === 'falta') medirOferta('oferta_clicou', origemDaMedicao('menu', onde, app))
                aoNavegar?.()
              }}
            >
              {conteudo(direita)}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

export default function MeusApps({ onde, tema, tem, variante = 'lista', aoNavegar }: Props) {
  const pathname = usePathname() ?? ''
  const daConta = useMeusApps(tem === undefined)
  const apps = tem === undefined ? daConta : tem
  const [aberto, setAberto] = useState(false)
  const fecharRef = useRef<HTMLButtonElement | null>(null)
  const s = ESTILO[tema]

  useEffect(() => {
    if (!aberto) return
    fecharRef.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [aberto])

  if (!apps) return null
  const aqui = ondeDeVerdade(onde, pathname, apps)

  if (variante === 'lista')
    return (
      <div className="space-y-1">
        <p className={s.titulo}>Meus apps</p>
        <Linhas onde={aqui} tema={tema} tem={apps} aoNavegar={aoNavegar} />
      </div>
    )

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label="Meus apps"
        className={`flex h-11 w-11 items-center justify-center rounded-full transition ${s.botao}`}
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
          {[5, 12, 19].flatMap((y) => [5, 12, 19].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2" />))}
        </svg>
      </button>
      {aberto && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Meus apps" onClick={() => setAberto(false)}>
          <div className={`w-full rounded-t-3xl border p-4 pb-[calc(16px+env(safe-area-inset-bottom))] shadow-xl sm:max-w-sm sm:rounded-3xl ${s.folha}`} onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between pl-1">
              <div>
                <p className="text-lg font-extrabold">Meus apps</p>
                <p className={`text-sm ${s.suave}`}>O mesmo login nos três.</p>
              </div>
              <button ref={fecharRef} type="button" onClick={() => setAberto(false)} aria-label="Fechar" className={`flex h-11 w-11 items-center justify-center rounded-full ${s.botao}`}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="h-5 w-5" aria-hidden>
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <Linhas onde={aqui} tema={tema} tem={apps} aoNavegar={() => setAberto(false)} comResumo />
          </div>
        </div>
      )}
    </>
  )
}
