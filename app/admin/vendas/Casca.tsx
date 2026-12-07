import Link from 'next/link'
import Chama from '@/components/fire/Chama'
import Abas from './Abas'
import AvisosNoCelular from './AvisosNoCelular'

/** A moldura do Demôi Fire: marca, avisos, volta ao BarberMeta e as abas. */
export default function Casca({ children, caminho }: { children: React.ReactNode; caminho?: string }) {
  return (
    <div className="fire-theme fire-fundo min-h-screen text-fire-texto">
      <header className="sticky top-0 z-30 border-b border-fire-borda/80 bg-fire-fundo/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pb-1 pt-3">
          <Link href="/admin/vendas" className="flex min-w-0 items-center gap-2.5">
            <Chama className="h-9 w-9 shrink-0 drop-shadow-[0_0_14px_rgba(255,107,26,0.45)]" />
            <span className="min-w-0">
              <span className="block whitespace-nowrap text-base font-bold leading-tight tracking-tight">
                Demôi <span className="bg-gradient-to-r from-fire-marca-forte to-fire-marca-clara bg-clip-text text-transparent">Fire</span>
              </span>
              <span className="hidden whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.16em] text-fire-suave sm:block">Central do admin</span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <AvisosNoCelular />
            <Link href="/dashboard" className="rounded-full border border-fire-borda px-2.5 py-1 text-xs font-semibold text-fire-suave transition hover:border-fire-suave/40 hover:text-fire-texto">
              <span className="sm:hidden">BM ↗</span><span className="hidden sm:inline">BarberMeta ↗</span>
            </Link>
          </div>
        </div>
        <Abas caminho={caminho} />
      </header>
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-6">{children}</div>
    </div>
  )
}
