/**
 * Manifesto do PWA do 2.0. Sem ele o iPhone não deixa ligar avisos: a Apple
 * só libera push para site adicionado à tela de início. O start_url leva
 * direto para a tela certa (painel do dono ou link do barbeiro).
 */
export function respostaManifesto(o: { nome: string; inicio: string; escopo: string }) {
  const manifesto = {
    name: o.nome,
    short_name: 'BarberMeta',
    description: 'Metas, ritmo e ranking da barbearia, dia a dia.',
    id: o.inicio,
    start_url: o.inicio,
    scope: o.escopo,
    display: 'standalone',
    background_color: '#080A0E',
    theme_color: '#080A0E',
    orientation: 'portrait',
    lang: 'pt-BR',
    icons: [
      { src: '/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
  return new Response(JSON.stringify(manifesto), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
