import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,tsx}',
  ],
  safelist: [
    'bar-bronze', 'bar-silver', 'bar-gold',
    'metal-text-bronze', 'metal-text-silver', 'metal-text-gold',
  ],
  theme: {
    extend: {
      colors: {
        // ── Tarefix (app/tarefix) ─────────────────────────────────────────
        // Valores em app/tarefix/tarefix.css (claro/escuro). Prefixo tf- para
        // não colidir com o BarberMeta. vermelho/amarelo/verde são RESERVADOS
        // ao termômetro (nunca em botão nem na marca).
        tf: {
          fundo: 'rgb(var(--tf-fundo) / <alpha-value>)',
          card: 'rgb(var(--tf-card) / <alpha-value>)',
          texto: 'rgb(var(--tf-texto) / <alpha-value>)',
          suave: 'rgb(var(--tf-suave) / <alpha-value>)',
          borda: 'rgb(var(--tf-borda) / <alpha-value>)',
          // var com o roxo de reserva: a conta só Extrafix troca pelo verde (tarefix.css)
          marca: 'rgb(var(--tf-marca, 91 61 245) / <alpha-value>)',
          'marca-forte': 'rgb(var(--tf-marca-forte, 74 45 224) / <alpha-value>)',
          'marca-clara': 'rgb(var(--tf-marca-clara) / <alpha-value>)',
          'marca-texto': 'rgb(var(--tf-marca-texto) / <alpha-value>)',
          vermelho: '#A3121F',
          amarelo: '#B8780C',
          verde: '#0E7A3B',
        },
        // ── BarberMeta 2.0 (/v2 e /b2) ──────────────────────────────────
        // Valores em components/bm2/bm2.css (escuro padrão, claro opcional).
        // ouro = ação e marca; ouro-dado = série dos gráficos; bom = bateu;
        // alerta = atenção. Texto nunca na cor da série.
        b2: {
          fundo: 'rgb(var(--b2-fundo) / <alpha-value>)',
          sup: 'rgb(var(--b2-sup) / <alpha-value>)',
          sup2: 'rgb(var(--b2-sup2) / <alpha-value>)',
          sup3: 'rgb(var(--b2-sup3) / <alpha-value>)',
          borda: 'rgb(var(--b2-borda) / <alpha-value>)',
          texto: 'rgb(var(--b2-texto) / <alpha-value>)',
          suave: 'rgb(var(--b2-suave) / <alpha-value>)',
          fraco: 'rgb(var(--b2-fraco) / <alpha-value>)',
          ouro: 'rgb(var(--b2-ouro) / <alpha-value>)',
          'ouro-texto': 'rgb(var(--b2-ouro-texto) / <alpha-value>)',
          'ouro-dado': 'rgb(var(--b2-ouro-dado) / <alpha-value>)',
          'sobre-ouro': 'rgb(var(--b2-sobre-ouro) / <alpha-value>)',
          bom: 'rgb(var(--b2-bom) / <alpha-value>)',
          'bom-texto': 'rgb(var(--b2-bom-texto) / <alpha-value>)',
          alerta: 'rgb(var(--b2-alerta) / <alpha-value>)',
          'alerta-texto': 'rgb(var(--b2-alerta-texto) / <alpha-value>)',
          bronze: 'rgb(var(--b2-bronze) / <alpha-value>)',
          prata: 'rgb(var(--b2-prata) / <alpha-value>)',
          'ouro-faixa': 'rgb(var(--b2-ouro-faixa) / <alpha-value>)',
        },
        // ── Demôi Fire (central do admin, /admin/vendas) ──────────────────
        // Quase preto quente, laranja de fogo na marca e nos botões (texto
        // escuro por cima), verde SÓ para dinheiro que sobra (lucro, alta) e
        // vermelho para o que cai. Texto sempre em texto/suave, nunca na cor
        // da série.
        // As cores vêm de variáveis (padrão laranja em :root, no globals.css)
        // para as mesmas abas vestirem o metal do 2.0 dentro de .fire-v2.
        fire: {
          fundo: 'rgb(var(--fire-fundo) / <alpha-value>)',
          painel: 'rgb(var(--fire-painel) / <alpha-value>)',
          painel2: 'rgb(var(--fire-painel2) / <alpha-value>)',
          borda: 'rgb(var(--fire-borda) / <alpha-value>)',
          texto: 'rgb(var(--fire-texto) / <alpha-value>)',
          suave: 'rgb(var(--fire-suave) / <alpha-value>)',
          marca: 'rgb(var(--fire-marca) / <alpha-value>)',
          'marca-forte': 'rgb(var(--fire-marca-forte) / <alpha-value>)',
          'marca-clara': 'rgb(var(--fire-marca-clara) / <alpha-value>)',
          verde: 'rgb(var(--fire-verde) / <alpha-value>)',
          vermelho: 'rgb(var(--fire-vermelho) / <alpha-value>)',
        },
        // ── Paleta da landing ─────────────────────────────────────────────
        // Contraste SELETIVO: o grosso da página é carvão + latão. O verde só
        // onde se pede ação, o vermelho só em detalhe. Tokens (e não hex solto)
        // porque a mesma cor aparece em botão, ícone e badge — e trocar em 20
        // arquivos é como uma paleta vira remendo.
        carvao: '#0A0A0C',        // fundo principal, mais fundo que o azul antigo
        'carvao-2': '#131318',    // blocos e cards sobre o fundo
        'carvao-3': '#1C1C22',    // bordas e divisores
        latao: '#F4B942',         // números herói, badges editoriais (mantido)
        'vermelho-poste': '#C8102E', // acento secundário: ícones e divisores
        // Verde de ação: 9,5:1 sobre o carvão (AA folgado), e o texto do botão
        // é o próprio carvão, que dá o mesmo contraste no sentido inverso.
        'verde-acao': '#22C55E',
        'verde-acao-hover': '#3DDC7A',
        background: 'rgb(var(--cor-background) / <alpha-value>)',
        surface: 'rgb(var(--cor-surface) / <alpha-value>)',
        'surface-2': 'rgb(var(--cor-surface-2) / <alpha-value>)',
        border: 'rgb(var(--cor-border) / <alpha-value>)',
        primary: 'rgb(var(--cor-primary) / <alpha-value>)',
        'primary-hover': 'rgb(var(--cor-primary-hover) / <alpha-value>)',
        text: 'rgb(var(--cor-text) / <alpha-value>)',
        'text-muted': 'rgb(var(--cor-text-muted) / <alpha-value>)',
        bronze: '#CD7F32',
        silver: '#A8A9AD',
        gold: '#FFD700',
        cream: '#FDFAF6',
        'cream-border': '#E8E2D9',
        'cream-surface': '#F0EBE3',
        'on-cream': '#12100E',
        'on-cream-muted': '#6B6055',
      },
      fontFamily: {
        serif: ['var(--font-dm-serif)', 'Georgia', 'serif'],
        sans: ['var(--font-dm-sans)', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'bronze-metal': 'linear-gradient(135deg, #8B4513 0%, #CD7F32 30%, #E8A855 50%, #CD7F32 70%, #8B4513 100%)',
        'silver-metal': 'linear-gradient(135deg, #6B7280 0%, #9CA3AF 30%, #D1D5DB 50%, #9CA3AF 70%, #6B7280 100%)',
        'gold-metal': 'linear-gradient(135deg, #92400E 0%, #D97706 25%, #FFD700 50%, #D97706 75%, #92400E 100%)',
      },
      boxShadow: {
        bronze: '0 0 12px 2px rgba(205, 127, 50, 0.45)',
        silver: '0 0 12px 2px rgba(168, 169, 173, 0.45)',
        gold: '0 0 16px 4px rgba(255, 215, 0, 0.55)',
        'primary-glow': '0 0 20px rgba(37, 99, 235, 0.4)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '-200% center' },
          '100%': { backgroundPosition: '200% center' },
        },
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        shimmer: 'shimmer 2.5s linear infinite',
        'fade-in': 'fade-in 0.4s ease-out forwards',
      },
    },
  },
  plugins: [],
}

export default config
