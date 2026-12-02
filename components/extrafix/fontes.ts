import localFont from 'next/font/local'

/**
 * Fontes da identidade do EXTRAFIX (direção A · "o x que vira mais"):
 * Inter Tight 800 no logo e nos títulos, Inter no texto. Hospedadas aqui
 * (OFL, ver fontes/LICENSE-OFL.txt), como no Tarefix, para o build não
 * depender do Google.
 */
export const interTight = localFont({
  src: [{ path: './fontes/inter-tight-800.woff2', weight: '800', style: 'normal' }],
  variable: '--xf-titulo',
  display: 'swap',
  fallback: ['Inter', 'system-ui', 'sans-serif'],
})

export const inter = localFont({
  src: [{ path: './fontes/inter-variavel.woff2', weight: '100 900', style: 'normal' }],
  variable: '--xf-texto',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
})
