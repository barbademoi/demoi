/**
 * MARCA DO BARBERMETA: o B dentro do anel de meta (80% cheio, começando no
 * topo, como um progresso). O anel é a meta do mês; o B, a barbearia.
 *
 * Arquivos gerados a partir do mesmo desenho:
 * - public/logo-barbermeta.png (símbolo + nome, para fundo escuro)
 * - public/icone-*.png, public/apple-touch-icon.png, app/icon.svg (ícones)
 */

/** Proporção do PNG do logotipo (largura ÷ altura). */
const PROPORCAO_LOGO = 1024 / 216

/** Logotipo completo (símbolo + "BarberMeta"), para fundo escuro. */
export function LogoBarberMeta({ altura = 34, className = '' }: { altura?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- PNG estático pequeno; next/image não ajuda aqui.
    <img
      src="/logo-barbermeta.png"
      alt="BarberMeta"
      width={Math.round(altura * PROPORCAO_LOGO)}
      height={altura}
      className={`inline-block ${className}`}
      style={{ height: altura, width: 'auto' }}
    />
  )
}

/**
 * Só o símbolo, sem fundo, para fundo escuro. Cores chapadas de propósito:
 * em tamanho pequeno o gradiente não aparece, e um <defs> com id repetiria o
 * mesmo id várias vezes na página.
 */
export function SimboloBarberMeta({ tamanho = 28, className = '' }: { tamanho?: number; className?: string }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="70 70 372 372" aria-hidden className={`shrink-0 ${className}`}>
      <circle cx="256" cy="256" r="168" fill="none" stroke="#3A2F21" strokeWidth="36" />
      <circle cx="256" cy="256" r="168" fill="none" stroke="#F0B429" strokeWidth="36" strokeLinecap="round" strokeDasharray="844.5 1055.6" transform="rotate(-90 256 256)" />
      <path fillRule="evenodd" fill="#F6EFE3" d="M184 166Q184 158 192 158H268C309 158 333 180 333 213C333 233 322 248 305 255C328 263 343 282 343 308C343 343 315 366 273 366H192Q184 366 184 358ZM225 192H263C282 192 292 200 292 215C292 230 282 238 263 238H225ZM225 270H269C290 270 302 280 302 297C302 314 290 324 269 324H225Z" />
    </svg>
  )
}
