'use client'

import Link from 'next/link'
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
 * para conhecer (e comprar). `variante="lista"` vai no menu lateral (no
 * topo, como no BarberMeta); `variante="faixa"` é a fileira à mostra no
 * topo do celular do Tarefix e do Extrafix; `variante="completa"` tem o
 * resumo de cada app (página Mais). `tema="b2"` é o BarberMeta 2.0.
 */
type Tema = 'bm' | 'tf' | 'b2'
type Props = { onde: AppId; tema: Tema; tem?: AppsDaConta | null; variante?: 'lista' | 'faixa' | 'completa'; aoNavegar?: () => void }

const ESTILO: Record<Tema, { titulo: string; linha: string; aqui: string; suave: string }> = {
  bm: {
    titulo: 'px-4 pb-1 pt-1 font-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-text-muted',
    linha: 'flex items-center gap-3 rounded-xl px-4 py-2.5 font-sans text-sm text-text-muted transition-colors hover:bg-surface-2 hover:text-text',
    aqui: 'flex items-center gap-3 rounded-xl bg-surface-2 px-4 py-2.5 font-sans text-sm font-semibold text-text',
    suave: 'text-text-muted',
  },
  b2: {
    titulo: 'px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-b2-fraco',
    linha: 'flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[14px] font-semibold text-b2-suave transition-colors hover:bg-b2-sup2 hover:text-b2-texto',
    aqui: 'flex min-h-[44px] items-center gap-3 rounded-xl bg-b2-ouro/10 px-3 text-[14px] font-semibold text-b2-ouro-texto',
    suave: 'text-b2-suave',
  },
  tf: {
    titulo: 'px-3 pb-1 text-xs font-extrabold uppercase tracking-[0.14em] text-tf-suave',
    linha: 'flex min-h-[48px] items-center gap-3 rounded-xl px-3 font-bold text-tf-texto transition hover:bg-tf-marca-clara/60',
    aqui: 'flex min-h-[48px] items-center gap-3 rounded-xl bg-tf-marca-clara px-3 font-bold text-tf-marca-texto',
    suave: 'text-tf-suave',
  },
}

/** No BarberMeta 2.0 os três apps abrem lá dentro. */
const LINK_V2: Record<AppId, string> = { barbermeta: '/v2', tarefix: '/v2/tarefix', extrafix: '/v2/extrafix' }

/** No painel do Tarefix com os dois apps, a parte de vendas é o Extrafix. */
function ondeDeVerdade(onde: AppId, pathname: string, tem: AppsDaConta, tema: Tema): AppId {
  // 2.0: o app aberto é o do endereço (/v2/tarefix, /v2/extrafix); conta só
  // Extrafix também abre equipe e ajustes por /v2/tarefix
  if (tema === 'b2') {
    if (pathname === LINK_V2.extrafix || pathname.startsWith(`${LINK_V2.extrafix}/`)) return 'extrafix'
    if (pathname === LINK_V2.tarefix || pathname.startsWith(`${LINK_V2.tarefix}/`)) return tem.tarefix || !tem.extrafix ? 'tarefix' : 'extrafix'
    return 'barbermeta'
  }
  if (onde === 'barbermeta' || !(tem.tarefix && tem.extrafix)) return onde
  return pathname.startsWith('/tarefix/painel/vendas') || pathname.startsWith('/tarefix/painel/plano-vendas') ? 'extrafix' : 'tarefix'
}

/** Para onde cada app leva: abre o que tem; o que falta leva para conhecer. */
function destino(app: AppId, sit: ReturnType<typeof situacaoDoApp>, tem: AppsDaConta, onde: AppId, tema?: Tema): string {
  if (tema === 'b2' && (sit === 'tem' || sit === 'aqui')) return LINK_V2[app]
  return sit === 'tem' ? LINK_ABRIR[app] : sit === 'analise' ? '/dashboard/tarefix' : linkConhecer(app, tem, 'menu', onde)
}

/** Fileira à mostra no topo do celular (Tarefix e Extrafix): os três apps lado a lado. */
function Faixa({ onde, tem }: { onde: AppId; tem: AppsDaConta }) {
  return (
    <nav aria-label="Meus apps" className="grid grid-cols-3 gap-2">
      {ORDEM_DOS_APPS.map((app) => {
        const sit = situacaoDoApp(app, tem, onde)
        const falta = sit === 'falta'
        const conteudo = (
          <>
            <span className="relative shrink-0">
              <IconeApp app={app} tamanho={20} />
              {falta && (
                <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-[#B8892B] text-white ring-2 ring-tf-card">
                  <Cadeado className="h-2.5 w-2.5" />
                </span>
              )}
            </span>
            <span className="min-w-0 truncate">{NOME_DO_APP[app]}</span>
          </>
        )
        // apertado de propósito: "BarberMeta" inteiro até num celular de 360px
        const base = 'flex min-h-[44px] items-center justify-center gap-1 rounded-2xl border px-1.5 text-[11px] font-bold tracking-tight min-[380px]:text-[12px]'
        if (sit === 'aqui')
          return (
            <span key={app} className={`${base} border-tf-marca/40 bg-tf-marca-clara text-tf-marca-texto`} aria-current="page">
              {conteudo}
            </span>
          )
        return (
          <a
            key={app}
            href={destino(app, sit, tem, onde)}
            aria-label={falta ? `${NOME_DO_APP[app]}: conhecer` : sit === 'analise' ? `${NOME_DO_APP[app]}: em análise` : `Abrir o ${NOME_DO_APP[app]}`}
            className={`${base} transition ${falta ? 'border-dashed border-tf-borda bg-tf-card/60 text-tf-suave' : 'border-tf-borda bg-tf-card text-tf-texto'}`}
            onClick={() => {
              if (falta) medirOferta('oferta_clicou', origemDaMedicao('menu', onde, app))
            }}
          >
            {conteudo}
          </a>
        )
      })}
    </nav>
  )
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
        // 2.0: o app aberto também é link (volta para o início dele)
        if (sit === 'aqui' && tema === 'b2')
          return (
            <li key={app}>
              <Link href={LINK_V2[app]} className={s.aqui} aria-current="page" onClick={() => aoNavegar?.()}>
                {conteudo(<span className={`text-[11px] font-semibold ${s.suave}`}>aqui</span>)}
              </Link>
            </li>
          )
        if (sit === 'aqui')
          return (
            <li key={app} className={s.aqui} aria-current="page">
              {conteudo(<span className={`text-[11px] font-semibold ${s.suave}`}>aqui</span>)}
            </li>
          )
        const href = destino(app, sit, tem, onde, tema)
        // 2.0: os apps que a conta tem abrem dentro do 2.0 (sem recarregar)
        if (tema === 'b2' && sit === 'tem')
          return (
            <li key={app}>
              <Link href={href} className={s.linha} onClick={() => aoNavegar?.()}>
                {conteudo(<span className={`text-xs font-semibold ${s.suave}`}>Abrir ›</span>)}
              </Link>
            </li>
          )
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
  const s = ESTILO[tema]

  if (!apps) return null
  const aqui = ondeDeVerdade(onde, pathname, apps, tema)

  if (variante === 'faixa') return <Faixa onde={aqui} tem={apps} />

  return (
    <div className="space-y-1">
      <p className={s.titulo}>Meus apps</p>
      <Linhas onde={aqui} tema={tema} tem={apps} aoNavegar={aoNavegar} comResumo={variante === 'completa'} />
    </div>
  )
}
