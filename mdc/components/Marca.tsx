/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'

export default function Marca({ href = '/', pequeno = false }: { href?: string; pequeno?: boolean }) {
  const t = pequeno ? 32 : 40
  return (
    <Link href={href} className="inline-flex items-center gap-2.5" aria-label="MDC — Método Demôi de Crescimento">
      <img src="/marca/mdc-icone-simples.svg" alt="" width={t} height={t} />
      <span className="leading-tight">
        <span className={`block font-bold ${pequeno ? 'text-sm' : 'text-base'}`}>Método Demôi</span>
        <span className="block text-xs text-suave">de Crescimento</span>
      </span>
    </Link>
  )
}
