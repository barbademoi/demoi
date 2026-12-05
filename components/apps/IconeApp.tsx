import { IconeExtrafix } from '@/components/extrafix/Logo'
import type { AppId } from '@/lib/apps/regras'

/** Ícone de cada app (o mesmo da tela inicial do celular). */
export function IconeApp({ app, tamanho = 28 }: { app: AppId; tamanho?: number }) {
  if (app === 'extrafix') return <IconeExtrafix tamanho={tamanho} />
  if (app === 'tarefix')
    return (
      <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" aria-hidden className="shrink-0">
        <rect width="32" height="32" rx="8" fill="#5B3DF5" />
        <path d="M9.5 16.5l4.2 4.2 8.8-9.2" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" fill="none" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#111318" />
      <circle cx="10" cy="22" r="3" stroke="#C5A028" strokeWidth="1.8" />
      <circle cx="22" cy="22" r="3" stroke="#C5A028" strokeWidth="1.8" />
      <line x1="12.5" y1="20" x2="19.5" y2="12" stroke="#C5A028" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="19.5" y1="20" x2="12.5" y2="12" stroke="#C5A028" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16" cy="10" r="2" fill="#C5A028" />
    </svg>
  )
}

export function Cadeado({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`} aria-hidden>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}
