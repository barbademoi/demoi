/**
 * Manifesto PWA (o colaborador "instala" o próprio link na tela do celular).
 * marca 'extrafix' = nome, cores e ícone do Extrafix (contas só Extrafix).
 */
export function manifesto({ nome, nomeCurto, inicio, marca = 'tarefix', abrirCom = '' }: { nome: string; nomeCurto: string; inicio: string; marca?: 'tarefix' | 'extrafix'; abrirCom?: string }) {
  const xf = marca === 'extrafix'
  const pasta = xf ? '/extrafix' : '/tarefix'
  return {
    name: nome,
    short_name: nomeCurto,
    description: xf ? 'Plano de vendas de serviços extras pra barbearia.' : 'Checklist diário de tarefas da equipe.',
    lang: 'pt-BR',
    start_url: inicio + abrirCom,
    scope: xf && inicio.startsWith('/extrafix') ? '/' : inicio,
    id: inicio,
    display: 'standalone',
    orientation: 'portrait',
    background_color: xf ? '#0B0B0C' : '#F4F3F8',
    theme_color: xf ? '#0B0B0C' : '#5B3DF5',
    icons: [
      { src: `${pasta}/icone-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${pasta}/icone-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${pasta}/icone-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}

export function respostaManifesto(dados: ReturnType<typeof manifesto>) {
  return new Response(JSON.stringify(dados), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
