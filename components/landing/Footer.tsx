import Link from 'next/link'
import { SimboloBarberMeta } from '@/components/marca/BarberMeta'

export default function Footer() {
  return (
    <footer className="border-t border-white/5 bg-[#040B14] px-4 py-10 pb-24 sm:px-6 sm:pb-10">
      <div className="max-w-4xl mx-auto flex flex-col items-center gap-4 text-center">
        <div className="flex items-center gap-2">
          <SimboloBarberMeta tamanho={32} />
          <span className="font-bold text-xl">
            <span className="text-white">Barber</span>
            <span className="text-[#F0B429]">Meta</span>
          </span>
        </div>
        <p className="text-[#A0AEC0] text-sm">
          © 2026 BarberMeta · Cássia / MG
        </p>
        <p className="text-[#A0AEC0] text-sm">
          suporte@barbermeta.com.br
        </p>
        <Link
          href="/login"
          id="link-footer-login"
          className="gtm-link-anchor text-sm text-[#F4B942] transition-colors hover:text-white"
        >
          Já é cliente? Acessar minha conta →
        </Link>
        <div className="flex gap-4 text-xs text-[#A0AEC0]">
          <a href="/privacidade" id="link-footer-privacidade" className="gtm-link-anchor hover:text-white transition-colors">Política de privacidade</a>
          <span>·</span>
          <a href="/termos" id="link-footer-termos" className="gtm-link-anchor hover:text-white transition-colors">Termos de uso</a>
        </div>
      </div>
    </footer>
  )
}
