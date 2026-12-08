/**
 * MANIFESTO DO PWA DO BARBERMETA (/manifest.webmanifest).
 *
 * Existe por causa do iPhone. No Android e no computador, notificação push
 * funciona com o site aberto no navegador normal. No iOS, a Apple só libera
 * push pra site ADICIONADO À TELA DE INÍCIO — e, pra poder ser adicionado
 * como app, o site precisa de um manifesto com `display: standalone` e
 * ícones. Sem este arquivo, metade dos barbeiros simplesmente não receberia
 * nada, e não haveria o que depurar: a opção nem aparece no menu do Safari.
 *
 * `display: standalone` também é o que tira a barra de endereço quando o
 * dono abre pela tela de início — vira app, não aba.
 *
 * É uma rota comum (no grupo (manifesto)), e não o app/manifest.ts do Next,
 * de propósito: o manifest.ts é aplicado também em /tarefix e /extrafix e
 * passa por cima do manifesto deles. O Tarefix e o Extrafix salvos na tela
 * inicial abriam o BarberMeta (/dashboard). O layout raiz aponta para cá e
 * cada app troca pelo próprio no layout dele.
 */
export function GET() {
  const manifesto = {
    name: 'BarberMeta',
    short_name: 'BarberMeta',
    description: 'Metas, ranking e comissão da sua barbearia, dia a dia.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#16120D',
    theme_color: '#0A0A0C',
    orientation: 'portrait',
    lang: 'pt-BR',
    icons: [
      { src: '/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // `maskable` deixa o Android recortar no formato do sistema (círculo,
      // quadrado arredondado) sem comer o desenho: arte própria, sem cantos
      // arredondados e com o símbolo dentro da zona segura (80% do centro).
      { src: '/icone-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
  return new Response(JSON.stringify(manifesto), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
