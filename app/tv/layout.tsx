import type { Metadata, Viewport } from 'next'
import { fonteTitulo } from '@/components/bm2/fontes'
import '@/components/bm2/bm2.css'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

export const metadata: Metadata = {
  title: 'Modo TV · BarberMeta',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#0E0C09' }

/** Casca do Modo TV: sempre escura, tela inteira, sem login (o link é o segredo). */
export default function LayoutTv({ children }: { children: React.ReactNode }) {
  return <div className={`bm2 ${fonteTitulo.variable} min-h-dvh overflow-hidden`}>{children}</div>
}
