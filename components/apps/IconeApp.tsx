import { IconeExtrafix } from '@/components/extrafix/Logo'
import type { AppId } from '@/lib/apps/regras'

/** Ícone de cada app (o mesmo da tela inicial do celular). */
export function IconeApp({ app, tamanho = 28 }: { app: AppId; tamanho?: number }) {
  if (app === 'extrafix') return <IconeExtrafix tamanho={tamanho} />
  if (app === 'tarefix')
    return (
      <svg width={tamanho} height={tamanho} viewBox="0 0 512 512" aria-hidden className="shrink-0">
        <rect width="512" height="512" rx="112" fill="#5B3DF5" />
        <rect x="210" y="226" width="92" height="194" rx="46" fill="#fff" />
        <circle cx="256" cy="140" r="66" fill="#fff" />
        <path d="M222 140l24 23 44-46" fill="none" stroke="#5B3DF5" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  // BarberMeta: o B dentro do anel de meta (80% cheio). Sem gradiente nem
  // listras aqui de propósito: neste tamanho não aparecem, e um <defs> com id
  // repetiria o mesmo id várias vezes na página.
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 512 512" aria-hidden className="shrink-0">
      <rect width="512" height="512" rx="112" fill="#16120D" />
      <circle cx="256" cy="256" r="168" fill="none" stroke="#3A2F21" strokeWidth="36" />
      <circle cx="256" cy="256" r="168" fill="none" stroke="#F0B429" strokeWidth="36" strokeLinecap="round" strokeDasharray="844.5 1055.6" transform="rotate(-90 256 256)" />
      <path fillRule="evenodd" fill="#F6EFE3" d="M184 166Q184 158 192 158H268C309 158 333 180 333 213C333 233 322 248 305 255C328 263 343 282 343 308C343 343 315 366 273 366H192Q184 366 184 358ZM225 192H263C282 192 292 200 292 215C292 230 282 238 263 238H225ZM225 270H269C290 270 302 280 302 297C302 314 290 324 269 324H225Z" />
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
