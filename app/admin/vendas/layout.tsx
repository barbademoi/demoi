import type { Metadata, Viewport } from 'next'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import Casca from './Casca'

/**
 * DEMÔI FIRE · a central do admin dentro do BarberMeta (/admin/vendas).
 * Nome, ícone e manifesto próprios: salva na tela de início, vira o app
 * "Demôi Fire" (laranja, com a chama), separado do BarberMeta dos donos.
 * Ícones em public/fire (o mesmo esquema do Tarefix: o `icons` daqui passa
 * por cima do app/icon.svg da raiz, que é o do BarberMeta).
 */
export const metadata: Metadata = {
  title: { default: 'Demôi Fire', template: '%s · Demôi Fire' },
  description: 'Central do admin: vendas, lucro, acessos e links.',
  manifest: '/fire/manifest.webmanifest',
  icons: { icon: [{ url: '/fire/icone.svg', type: 'image/svg+xml' }], apple: '/fire/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Demôi Fire', statusBarStyle: 'black-translucent' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#0A0908' }

export default async function LayoutCentral({ children }: { children: React.ReactNode }) {
  await exigirAdminCentral()
  return <Casca>{children}</Casca>
}
