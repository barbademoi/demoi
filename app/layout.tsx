import type { Metadata, Viewport } from 'next'
import { DM_Serif_Display, DM_Sans, Inter } from 'next/font/google'
import './globals.css'
import MetaPixel from '@/components/MetaPixel'

const dmSerif = DM_Serif_Display({
  subsets: ['latin'],
  weight: ['400'],
  style: ['normal', 'italic'],
  variable: '--font-dm-serif',
  display: 'swap',
})

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-dm-sans',
  display: 'swap',
})

// Inter — fonte de interface do redesign (aplicada só onde referenciada,
// via a var CSS; carregá-la aqui não muda nada por si só).
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL('https://www.barbermeta.com.br'),
  title: 'BarberMeta',
  description: 'Acompanhamento diário de metas para barbearias',
  // o Tarefix e o Extrafix trocam pelo manifesto deles nos layouts de cada um
  manifest: '/manifest.webmanifest',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    // suppressHydrationWarning: o tema do Tarefix e do 2.0 é aplicado no <html>
    // antes da hidratação (data-tf-tema / data-b2-tema), de propósito.
    <html lang="pt-BR" className={`${dmSerif.variable} ${dmSans.variable} ${inter.variable}`} suppressHydrationWarning>
      <body className="font-sans bg-background text-text antialiased min-h-screen">
        <MetaPixel />
        {children}
      </body>
    </html>
  )
}
