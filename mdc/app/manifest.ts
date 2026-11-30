import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'MDC — Método Demôi de Crescimento',
    short_name: 'MDC',
    start_url: '/app',
    display: 'standalone',
    background_color: '#0B0B0C',
    theme_color: '#0B0B0C',
    icons: [
      { src: '/marca/mdc-icone-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/marca/mdc-icone-512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}
