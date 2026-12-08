import type { Metadata, Viewport } from 'next'
import Chama from '@/components/fire/Chama'
import InstalarFire from './InstalarFire'

/**
 * Demôi Fire · página pública de instalar o app (www.barbermeta.com.br/fire).
 *
 * Aponta para o manifesto do Fire: "Adicionar à Tela de Início" aqui cria o
 * app Demôi Fire, separado do BarberMeta. Aberta pelo ícone (sem endereço de
 * origem), manda direto para a Central.
 */
export const metadata: Metadata = {
  title: 'Instalar o Demôi Fire',
  description: 'O app do admin: vendas, lucro, acessos e links, com os avisos de venda no celular.',
  manifest: '/fire/manifest.webmanifest',
  icons: { icon: [{ url: '/fire/icone.svg', type: 'image/svg+xml' }], apple: '/fire/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Demôi Fire', statusBarStyle: 'black-translucent' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { themeColor: '#0A0908' }

export default function PaginaInstalarFire() {
  return (
    <main className="fire-theme fire-fundo min-h-screen text-fire-texto">
      <div className="mx-auto max-w-md px-4 pb-16 pt-10">
        <div className="flex items-center gap-3">
          <Chama className="h-12 w-12 drop-shadow-[0_0_18px_rgba(255,107,26,0.5)]" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Demôi <span className="bg-gradient-to-r from-fire-marca-forte to-fire-marca-clara bg-clip-text text-transparent">Fire</span>
            </h1>
            <p className="text-sm text-fire-suave">O app do admin, com os avisos de venda</p>
          </div>
        </div>
        <InstalarFire />
      </div>
    </main>
  )
}
