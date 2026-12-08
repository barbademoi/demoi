import Link from 'next/link'
import CTAButton from './CTAButton'
import { SimboloBarberMeta } from '@/components/marca/BarberMeta'

export default function Navbar() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#07111F]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link
          href="/"
          id="link-navbar-logo"
          aria-label="BarberMeta — início"
          className="gtm-link-anchor flex shrink-0 items-center gap-2"
        >
          <SimboloBarberMeta tamanho={28} />
          <span className="text-lg font-bold tracking-tight max-[350px]:hidden">
            <span className="text-white">Barber</span><span className="text-[#F0B429]">Meta</span>
          </span>
        </Link>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <Link
            href="/login"
            id="link-navbar-login-desktop"
            className="gtm-link-anchor hidden text-sm font-medium text-[#B8C3D1] transition-colors hover:text-white sm:inline"
          >
            Já tenho acesso →
          </Link>
          <div className="hidden sm:block">
            <CTAButton size="sm" label="Quero por R$ 97 →" id="cta-navbar-planos-desktop" gtmClass="gtm-cta-navbar" />
          </div>

          <div className="flex min-w-0 items-center gap-1.5 sm:hidden">
            <Link
              href="/login"
              id="link-navbar-login-mobile"
              className="gtm-link-anchor hidden min-h-11 shrink-0 items-center px-1.5 py-2 text-xs font-semibold text-[#D6DEE8] transition-colors hover:text-white min-[380px]:inline-flex"
            >
              Entrar
            </Link>
            <CTAButton size="sm" label="1 ano · R$ 97" id="cta-navbar-planos-mobile" gtmClass="gtm-cta-navbar" />
          </div>
        </div>
      </div>
    </header>
  )
}
