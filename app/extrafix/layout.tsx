import type { Metadata, Viewport } from 'next'
import { inter, interTight } from '@/components/extrafix/fontes'

// perto do banco (Supabase em us-west-2), como o Tarefix
export const preferredRegion = 'pdx1'

// EXTRAFIX: o plano de vendas do Tarefix, vendido separado (página de vendas
// e login próprios). Identidade "o x que vira mais": preto, verde neon, branco.
export const metadata: Metadata = {
  title: { default: 'Extrafix · plano de vendas de extras pra barbearia', template: '%s · Extrafix' },
  description: 'Seus barbeiros vendendo serviços extras e produtos todo dia: meta por nível, lembrete com frase pronta e aviso de cada venda no seu celular.',
  manifest: '/extrafix/manifest.webmanifest',
  icons: { icon: [{ url: '/extrafix/icon.svg', type: 'image/svg+xml' }, { url: '/extrafix/favicon-32.png', sizes: '32x32', type: 'image/png' }], apple: '/extrafix/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Extrafix', statusBarStyle: 'black' },
}

export const viewport: Viewport = { themeColor: '#0B0B0C' }

export default function ExtrafixLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${inter.variable} ${interTight.variable} min-h-dvh bg-[#0B0B0C] text-white antialiased`} style={{ fontFamily: 'var(--xf-texto), system-ui, sans-serif' }}>
      {children}
    </div>
  )
}
