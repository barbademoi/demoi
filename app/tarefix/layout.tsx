import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { ScriptTema } from '@/components/tarefix/ScriptTema'
import { OuvirSomVenda } from '@/components/tarefix/OuvirSomVenda'
import './tarefix.css'

// O banco (Supabase) fica em us-west-2 (Oregon): as telas do Tarefix rodam na
// região da Vercel mais próxima dele (pdx1), em vez da costa leste dos EUA.
// Cada tela faz várias consultas em sequência — perto do banco, cada uma leva
// poucos milissegundos em vez de ~70 ms. Vale para todas as páginas abaixo.
export const preferredRegion = 'pdx1'

// Tarefix: produto separado que roda dentro do site do BarberMeta.
// Tudo fica sob o wrapper .tarefix (fonte, cores e tema próprios).
//
// Plus Jakarta Sans hospedada aqui (OFL, ver fontes/LICENSE-OFL.txt), e não
// via next/font/google: o Google às vezes responde a URL do arquivo sem
// extensão e o build do Next quebra — o que derrubaria o deploy do BarberMeta.
const fonte = localFont({
  src: [
    { path: './fontes/plus-jakarta-sans-500.woff2', weight: '500', style: 'normal' },
    { path: './fontes/plus-jakarta-sans-700.woff2', weight: '700', style: 'normal' },
    { path: './fontes/plus-jakarta-sans-800.woff2', weight: '800', style: 'normal' },
  ],
  variable: '--tf-fonte',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
})

export const metadata: Metadata = {
  title: { default: 'Tarefix', template: '%s · Tarefix' },
  description: 'Checklist diário de tarefas da equipe.',
  robots: { index: false, follow: false },
  manifest: '/tarefix/manifest.webmanifest',
  icons: { icon: [{ url: '/tarefix/icon.svg', type: 'image/svg+xml' }], apple: '/tarefix/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'Tarefix', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4F3F8' },
    { media: '(prefers-color-scheme: dark)', color: '#14121F' },
  ],
}

export default function TarefixLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`tarefix ${fonte.variable} antialiased`}>
      <ScriptTema />
      <OuvirSomVenda />
      {children}
    </div>
  )
}
