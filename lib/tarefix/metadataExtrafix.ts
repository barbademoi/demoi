import type { Metadata } from 'next'
import { sessaoDono } from '@/lib/tarefix/dono'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'

/** Ícone, nome na tela inicial e manifesto do Extrafix. */
export function metadataExtrafix(manifesto: string): Metadata {
  return {
    manifest: manifesto,
    icons: { icon: [{ url: '/extrafix/icon.svg', type: 'image/svg+xml' }, { url: '/extrafix/favicon-32.png', sizes: '32x32', type: 'image/png' }], apple: '/extrafix/apple-touch-icon.png' },
    appleWebApp: { capable: true, title: 'Extrafix', statusBarStyle: 'black' },
  }
}

/**
 * Parte de vendas do painel de quem tem Tarefix E Extrafix: salvo na tela
 * inicial daqui, vira o app Extrafix (abre em /extrafix/app, que marca o
 * aparelho como Extrafix e entra). Nas outras telas do painel, é o Tarefix.
 * Conta só Extrafix já é Extrafix no painel inteiro (layout do painel).
 */
export async function metadataVendas(): Promise<Metadata> {
  const s = await sessaoDono()
  if (typeof s === 'string' || !tarefixLiberado(s.empresa) || !extrafixLiberado(s.empresa)) return {}
  return metadataExtrafix('/extrafix/manifest.webmanifest?inicio=app')
}
