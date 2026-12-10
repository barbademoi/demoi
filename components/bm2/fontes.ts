import localFont from 'next/font/local'

// Urbanist (OFL, ver fontes/LICENSE-OFL.txt), hospedada aqui como a do
// Tarefix: buscar no Google na hora do build já derrubou deploy. Arquivo
// variável (500 a 900), só o subconjunto latino, que cobre o português.
// O texto corrido usa a Inter que o layout raiz já carrega (--font-inter).
export const fonteTitulo = localFont({
  src: [{ path: './fontes/urbanist-latin.woff2', weight: '500 900', style: 'normal' }],
  variable: '--b2-fonte-titulo',
  display: 'swap',
  fallback: ['system-ui', 'sans-serif'],
})
