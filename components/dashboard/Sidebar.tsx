'use client'

import { useState, useEffect, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { logout } from '@/app/login/actions'
import BrandLogo from '@/components/BrandLogo'
import { SUPORTE, whatsappUrl } from '@/lib/suporte'
import { hasFeedback } from '@/lib/feedback/access'
import { hasFinanceiro } from '@/lib/financeiro/supabaseStore'
import { hasReuniao } from '@/lib/reuniao/access'
import { ehAssinanteAtivo } from '@/lib/chat/acesso'
import { contarChatNaoLidas } from '@/lib/chat/naoLidas'
import { createClient as createBrowserClient } from '@/lib/supabase/client'
import { contarCondutaNaoLidas } from '@/lib/conduta/unread'
import type { BrindoletaStatus } from '@/lib/brindoleta/config'
import PreviewPlusModal from './PreviewPlusModal'
import BrindoletaLaunchModal from './BrindoletaLaunchModal'
import MeusApps from '@/components/apps/MeusApps'
import TrocaUnidade from './TrocaUnidade'
import OfertaAppsPopup from '@/components/apps/OfertaAppsPopup'

const COMPORTAMENTO_HREF = '/dashboard/comportamento'

interface Props {
  barbeariaNome: string
  onFerramentasClick?: () => void
  showFerramentas?: boolean
  // Seções do dono abertas pelo menu (Premiações / Destaques). Antes ficavam
  // no topo da home; agora são itens próprios.
  secaoDono?: 'premiacoes' | 'destaques'
  onPremiacoesClick?: () => void
  onDestaquesClick?: () => void
  // Link "Conceder acesso" (cortesia) — só habilitado pra conta do dono.
  mostrarCortesias?: boolean
  // Brindoleta: modal se auto-gate por status.
  brindoletaStatus?: BrindoletaStatus | null
}

type NavItem = {
  href: string
  label: string
  icon: ReactNode
  badge?: string
  // Item em destaque permanente (fica realçado mesmo quando não está ativo).
  destaque?: boolean
  // Itens marcados como adicional PLUS. Cadeado aparece se o usuario nao
  // tem acesso (nem grandfather nem grant ativo).
  requires?: 'feedback' | 'financeiro'
  // Item em PREVIEW restrito (allowlist por e-mail). Fica ESCONDIDO pra quem
  // não tem acesso — não mostra cadeado. Habilitado só pra conta do dono.
  previewReuniao?: boolean
  // Brindoleta em teste: só aparece pra conta liberada (allowlist por e-mail).
  soBrindoleta?: boolean
  // Chat: exclusivo de assinante ATIVO. Some do menu pra vitalício e pra quem
  // não assina — não é cadeado de upsell, é item que não existe pra eles.
  soAssinante?: boolean
}

const navItems: NavItem[] = [
  {
    href: '/dashboard',
    label: 'Dashboard',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    ),
  },
  {
    href: '/dashboard/chat',
    label: 'Chat',
    soAssinante: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
    ),
  },
  {
    href: '/treinamentos',
    label: 'Aulas de uso',
    badge: 'ASSISTA',
    destaque: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <circle cx="12" cy="12" r="10" />
        <polygon points="10 8 16 12 10 16 10 8" />
      </svg>
    ),
  },
  {
    href: '/dashboard/brindoleta',
    label: 'Brindoleta',
    badge: 'NOVO',
    destaque: true,
    soBrindoleta: true,
    icon: (
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 drop-shadow-[0_0_5px_rgba(216,255,0,0.28)]" aria-hidden>
        <path d="M9.6 1.5h4.8L12 5.2 9.6 1.5Z" fill="#d8ff00" stroke="#11110f" strokeWidth="0.7" />
        <path d="M12 12V3a9 9 0 0 1 7.79 4.5L12 12Z" fill="#d8ff00" stroke="#11110f" strokeWidth="0.8" />
        <path d="m12 12 7.79-4.5a9 9 0 0 1 0 9L12 12Z" fill="#ff6045" stroke="#11110f" strokeWidth="0.8" />
        <path d="m12 12 7.79 4.5A9 9 0 0 1 12 21v-9Z" fill="#ffd149" stroke="#11110f" strokeWidth="0.8" />
        <path d="M12 12v9a9 9 0 0 1-7.79-4.5L12 12Z" fill="#35b7eb" stroke="#11110f" strokeWidth="0.8" />
        <path d="m12 12-7.79 4.5a9 9 0 0 1 0-9L12 12Z" fill="#9365ed" stroke="#11110f" strokeWidth="0.8" />
        <path d="M12 12 4.21 7.5A9 9 0 0 1 12 3v9Z" fill="#f44696" stroke="#11110f" strokeWidth="0.8" />
        <circle cx="12" cy="12" r="2.6" fill="#11110f" stroke="#f7f2e8" strokeWidth="1.2" />
        <circle cx="12" cy="12" r="0.75" fill="#d8ff00" />
      </svg>
    ),
  },
  {
    href: '/dashboard/lancamento-diario',
    label: 'Lançamento diário',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
      </svg>
    ),
  },
  {
    href: '/dashboard/importar-relatorio',
    label: 'Importar relatório',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    ),
  },
  {
    href: '/dashboard/historico-lancamentos',
    label: 'Lançamento de pontos',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M3 3v18h18" />
        <path d="M7 14l4-4 4 4 5-5" />
      </svg>
    ),
  },
  {
    href: '/dashboard/relatorio-pontos',
    label: 'Conferência de pontos',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M9 17V7m4 10V11m4 6V9" />
        <rect x="3" y="3" width="18" height="18" rx="2" />
      </svg>
    ),
  },
  {
    href: '/cards',
    label: 'Cards PNG',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </svg>
    ),
  },
  {
    href: '/dashboard/feedback-cliente',
    label: 'Feedback Premiado',
    badge: 'PLUS',
    requires: 'feedback',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      </svg>
    ),
  },
  {
    href: '/dashboard/financeiro',
    label: 'Financeiro',
    badge: 'PLUS',
    requires: 'financeiro',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <line x1="12" y1="1" x2="12" y2="23" />
        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    ),
  },
  {
    href: '/dashboard/comportamento',
    label: 'Comportamento',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <polyline points="22 4 12 14.01 9 11.01" />
      </svg>
    ),
  },
  {
    href: '/dashboard/como-usar',
    label: 'Como usar',
    badge: 'GUIA',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <circle cx="12" cy="12" r="10" />
        <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
        <line x1="12" y1="17" x2="12.01" y2="17" />
      </svg>
    ),
  },
  {
    href: '/dashboard/reuniao',
    label: 'Reunião',
    badge: 'PREVIEW',
    previewReuniao: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    href: '/configuracoes',
    label: 'Configurações',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
]

export default function Sidebar({ barbeariaNome, onFerramentasClick, showFerramentas = false, secaoDono, onPremiacoesClick, onDestaquesClick, mostrarCortesias = false, brindoletaStatus = null }: Props) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  // Estado de acesso aos modulos PLUS. undefined = ainda verificando
  // (nao mostra cadeado nem nao-mostra, evita flash).
  const [access, setAccess] = useState<{
    feedback?: boolean
    financeiro?: boolean
    reuniao?: boolean
    assinante?: boolean
  }>({})
  const [showPreview, setShowPreview] = useState(false)
  // Não lidas do módulo de comportamento (mensagens identificadas do barbeiro).
  const [condutaNaoLidas, setCondutaNaoLidas] = useState(0)
  const [chatNaoLidas, setChatNaoLidas] = useState(0)

  useEffect(() => {
    let cancel = false
    Promise.all([
      hasFeedback(), hasFinanceiro(), hasReuniao(), ehAssinanteAtivo(createBrowserClient()),
    ]).then(([f, fi, re, as_]) => {
      if (!cancel) setAccess({ feedback: f, financeiro: fi, reuniao: re, assinante: as_ })
    }).catch(() => { /* sem cadeado em caso de erro */ })
    return () => { cancel = true }
  }, [])

  // Reconta as não lidas a cada navegação (pathname muda) — reflete o dono
  // abrindo a caixa e lendo as mensagens.
  useEffect(() => {
    let cancel = false
    contarCondutaNaoLidas().then(n => { if (!cancel) setCondutaNaoLidas(n) }).catch(() => {})
    // Só conta pra quem tem o chat. Sem esta guarda, os ~600 vitalícios
    // pagariam 3 consultas por navegação por um item que nem aparece pra eles.
    if (access.assinante === true) {
      contarChatNaoLidas().then(n => { if (!cancel) setChatNaoLidas(n) }).catch(() => {})
    }
    return () => { cancel = true }
  }, [pathname, access.assinante])

  return (
    <>
      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 z-40 h-14 bg-surface border-b border-border flex items-center px-4 gap-3">
        <button
          onClick={() => setOpen(true)}
          className="text-text-muted hover:text-text transition-colors p-1"
          aria-label="Abrir menu"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <BrandLogo size="sm" />
        <Link href="/unidades" className="text-text-muted text-xs font-sans truncate hover:text-text" title="Trocar de unidade">{barbeariaNome}</Link>
      </div>

      {/* Mobile backdrop */}
      {open && (
        <div
          className="lg:hidden fixed inset-0 bg-black/70 z-40"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed left-0 top-0 h-full w-64 bg-surface border-r border-border
          flex flex-col z-50
          transition-transform duration-300 ease-in-out
          ${open ? 'translate-x-0' : '-translate-x-full'}
          lg:translate-x-0
        `}
      >
        {/* Brand */}
        <div className="px-6 py-5 border-b border-border flex items-center justify-between">
          <div>
            <BrandLogo size="md" />
            <p className="text-text-muted text-xs font-sans mt-1.5 leading-snug">{barbeariaNome}</p>
            <TrocaUnidade aoNavegar={() => setOpen(false)} />
          </div>
          <button
            onClick={() => setOpen(false)}
            className="lg:hidden text-text-muted hover:text-text transition-colors"
            aria-label="Fechar menu"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {/* Meus apps: BarberMeta, Tarefix e Extrafix com o mesmo login */}
          <div className="mb-2 border-b border-border pb-3">
            <MeusApps onde="barbermeta" tema="bm" aoNavegar={() => setOpen(false)} />
          </div>
          {navItems.map((item) => {
            // Item de PREVIEW restrito: só aparece pra quem tem acesso
            // (allowlist). Enquanto verifica (undefined) fica escondido.
            if (item.previewReuniao && access.reuniao !== true) return null
            // Chat: escondido enquanto verifica (undefined) e pra quem não é
            // assinante ativo. Sem cadeado — não é upsell de módulo.
            if (item.soAssinante && access.assinante !== true) return null
            const active = pathname === item.href && !showFerramentas
            // Cadeado: so se o item exige acesso E ja sabemos que nao tem.
            // Enquanto undefined (verificando), nao mostra nada — evita
            // flash visual.
            const locked = !!item.requires && access[item.requires] === false
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={(e) => {
                  // Bloqueado: intercepta e abre preview em vez de navegar.
                  if (locked) {
                    e.preventDefault()
                    setShowPreview(true)
                  }
                  setOpen(false)
                }}
                className={`
                  flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm
                  transition-colors
                  ${active
                    ? 'bg-primary/15 text-primary font-semibold'
                    : item.destaque
                      ? 'bg-primary/10 text-primary font-semibold ring-1 ring-inset ring-primary/40 hover:bg-primary/20'
                      : 'text-text-muted hover:text-text hover:bg-surface-2'}
                `}
              >
                {item.icon}
                <span className="flex-1 truncate">{item.label}</span>
                {item.soAssinante && chatNaoLidas > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold shrink-0">
                    {chatNaoLidas}
                  </span>
                )}
                {item.href === COMPORTAMENTO_HREF && condutaNaoLidas > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold shrink-0">
                    {condutaNaoLidas}
                  </span>
                )}
                {locked && (
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3.5 h-3.5 shrink-0 text-[#D4A85A]/80"
                    aria-label="Bloqueado"
                  >
                    <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                )}
                {item.badge && (
                  <span
                    className={
                      item.destaque
                        ? 'text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded bg-primary text-white shrink-0'
                        : 'text-[9px] font-semibold tracking-wider px-1.5 py-0.5 rounded border border-[#D4A85A]/40 text-[#D4A85A]/80'
                    }
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            )
          })}

          {/* Premiações — o bloco de premiação do mês, agora fora da home. */}
          {onPremiacoesClick && (
            <button
              onClick={() => { onPremiacoesClick(); setOpen(false) }}
              className={`
                w-full flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm
                transition-colors text-left
                ${secaoDono === 'premiacoes'
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <circle cx="12" cy="8" r="6" />
                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
              </svg>
              Premiações
            </button>
          )}

          {/* Destaques do mês — o widget de destaques, agora fora da home. */}
          {onDestaquesClick && (
            <button
              onClick={() => { onDestaquesClick(); setOpen(false) }}
              className={`
                w-full flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm
                transition-colors text-left
                ${secaoDono === 'destaques'
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              Destaques
            </button>
          )}

          {/* Minhas vendas (central de vendas) — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/vendas"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/vendas' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <line x1="12" y1="1" x2="12" y2="23" />
                <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              <span className="flex-1 truncate">Minhas vendas</span>
            </Link>
          )}

          {/* Conceder acesso (cortesia) — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/cortesias"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/cortesias' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <line x1="19" y1="8" x2="19" y2="14" />
                <line x1="22" y1="11" x2="16" y2="11" />
              </svg>
              <span className="flex-1 truncate">Conceder acesso</span>
            </Link>
          )}

          {/* Unidades: juntar acessos de várias barbearias num login — SÓ a conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/unidades"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/unidades' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M7 7h11l-3-3M17 17H6l3 3" />
              </svg>
              <span className="flex-1 truncate">Juntar unidades</span>
            </Link>
          )}

          {/* Uso das barbearias — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/uso"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/uso' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
              <span className="flex-1 truncate">Uso das barbearias</span>
            </Link>
          )}

          {/* Saúde dos clientes — painel de CS exclusivo da conta administradora. */}
          {mostrarCortesias && (
            <Link
              href="/admin/saude-clientes"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/saude-clientes' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M3 12h4l2-7 4 14 2-7h6" />
                <path d="M21 12a9 9 0 1 1-2.64-6.36" opacity=".45" />
              </svg>
              <span className="flex-1 truncate">Saúde dos Clientes</span>
            </Link>
          )}

          {/* WhatsApp dos donos — lista e exportação em CSV, só pro admin. */}
          {mostrarCortesias && (
            <Link
              href="/admin/whatsapps"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/whatsapps' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.9-.9L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z" />
              </svg>
              <span className="flex-1 truncate">WhatsApp dos donos</span>
            </Link>
          )}

          {/* Crescimento das barbearias — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/crescimento"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/crescimento' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
                <polyline points="17 6 23 6 23 12" />
              </svg>
              <span className="flex-1 truncate">Crescimento</span>
            </Link>
          )}

          {/* Assinaturas — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/assinaturas"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/assinaturas' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
              <span className="flex-1 truncate">Assinaturas</span>
            </Link>
          )}

          {/* Chat dos assinantes — visível SÓ pra conta do dono. */}
          {mostrarCortesias && (
            <Link
              href="/admin/chat"
              onClick={() => setOpen(false)}
              className={`
                flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm transition-colors
                ${pathname === '/admin/chat' && !showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
              <span className="flex-1 truncate">Chat dos assinantes</span>
            </Link>
          )}

          {/* Metas & Pontos button */}
          {onFerramentasClick && (
            <button
              onClick={() => { onFerramentasClick(); setOpen(false) }}
              className={`
                w-full flex items-center gap-3 px-4 py-3 rounded-xl font-sans text-sm
                transition-colors text-left
                ${showFerramentas
                  ? 'bg-primary/15 text-primary font-semibold'
                  : 'text-text-muted hover:text-text hover:bg-surface-2'}
              `}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
              Metas & Pontos
            </button>
          )}
        </nav>

        {/* Suporte */}
        <div className="p-3 border-t border-border">
          <a
            href={whatsappUrl()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="w-full flex items-center gap-3 px-4 py-3 bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#25D366] rounded-xl font-sans text-sm font-semibold transition-colors"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 shrink-0" aria-hidden>
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413"/>
            </svg>
            <span className="flex-1 text-left">Suporte WhatsApp</span>
          </a>
          <p className="text-[10px] text-text-muted font-sans text-center mt-2">
            {SUPORTE.whatsappDisplay}
          </p>
        </div>

        {/* Logout */}
        <div className="p-3 border-t border-border">
          <form action={logout}>
            <button
              type="submit"
              className="w-full flex items-center gap-3 px-4 py-3 text-text-muted hover:text-text hover:bg-surface-2 rounded-xl font-sans text-sm transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 shrink-0">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              Sair
            </button>
          </form>
        </div>
      </aside>

      <BrindoletaLaunchModal status={brindoletaStatus} />
      <OfertaAppsPopup onde="barbermeta" paginas={['/dashboard', '/dashboard/*']} />
      <PreviewPlusModal open={showPreview} onClose={() => setShowPreview(false)} />
    </>
  )
}
