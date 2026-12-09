import type { Metadata, Viewport } from 'next'
import { fonteTitulo } from '@/components/bm2/fontes'
import { ScriptTema } from '@/components/bm2/ScriptTema'
import '@/components/bm2/bm2.css'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

export const metadata: Metadata = {
  title: 'Minha meta · BarberMeta',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#0E0C09',
}

/** Casca da tela 2.0 do barbeiro. Sem login: o link é o segredo (como o /b). */
export default function LayoutB2({ children }: { children: React.ReactNode }) {
  return (
    <div className={`bm2 ${fonteTitulo.variable} min-h-dvh`}>
      <ScriptTema />
      <div className="mx-auto w-full max-w-[560px] pb-[max(24px,env(safe-area-inset-bottom))]">{children}</div>
    </div>
  )
}
