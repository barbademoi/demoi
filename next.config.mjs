/** @type {import('next').NextConfig} */
const nextConfig = {
  // As imagens da Retrospectiva (next/og) leem a fonte do disco.
  experimental: {
    outputFileTracingIncludes: {
      '/v2/retrospectiva/imagem': ['./public/fontes/*.ttf'],
      '/b2/[codigo]/retrospectiva/imagem': ['./public/fontes/*.ttf'],
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
      },
    ],
  },
  // Tarefix: permite importar os .sql como texto (a tela /tarefix/instalar
  // mostra o SQL de instalação com botão "Copiar").
  webpack(config) {
    config.module.rules.push({ test: /\.sql$/, type: 'asset/source' })
    // Calculadora (/extra) e página de venda (/extrafix/comprar) do Extrafix: o HTML publicado é servido como texto.
    config.module.rules.push({ test: /(public[\\/]extra|conteudo)[\\/].*\.html$/, type: 'asset/source' })
    return config
  },
  // Cache-Control headers para evitar que navegadores agressivos (Safari iOS)
  // sirvam HTML antigo após um deploy. Rotas dinâmicas/autenticadas não devem
  // ser cacheadas. Assets estáticos em _next/static continuam com o cache
  // padrão imutável do Next.js (não são afetados).
  async headers() {
    const NO_CACHE = [
      {
        key: 'Cache-Control',
        value: 'no-store, no-cache, must-revalidate, max-age=0',
      },
    ]

    return [
      { source: '/',                            headers: NO_CACHE },
      { source: '/dashboard/:path*',            headers: NO_CACHE },
      { source: '/configuracoes/:path*',        headers: NO_CACHE },
      { source: '/cards/:path*',                headers: NO_CACHE },
      { source: '/treinamentos/:path*',         headers: NO_CACHE },
      { source: '/admin/:path*',                headers: NO_CACHE },
      { source: '/b/:path*',                    headers: NO_CACHE },
      { source: '/b2/:path*',                   headers: NO_CACHE },
      { source: '/v2/:path*',                   headers: NO_CACHE },
      { source: '/v2',                          headers: NO_CACHE },
      { source: '/tv/:path*',                   headers: NO_CACHE },
      { source: '/onboarding/:path*',           headers: NO_CACHE },
      { source: '/boas-vindas',                 headers: NO_CACHE },
      { source: '/comprar',                     headers: NO_CACHE },
      { source: '/aguardando',                  headers: NO_CACHE },
      { source: '/login',                       headers: NO_CACHE },
      { source: '/esqueci-senha',               headers: NO_CACHE },
      { source: '/redefinir-senha',             headers: NO_CACHE },
      { source: '/redefinir-senha-obrigatoria', headers: NO_CACHE },
      { source: '/tarefix/:path*',              headers: NO_CACHE },
      { source: '/fire',                        headers: NO_CACHE },
      // service worker do Demôi Fire: mora em /fire/ mas cuida da Central (/admin/vendas)
      { source: '/fire/sw.js',                  headers: [...NO_CACHE, { key: 'Service-Worker-Allowed', value: '/admin/vendas' }] },
    ]
  },
}

export default nextConfig
