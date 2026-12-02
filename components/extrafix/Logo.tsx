import { interTight } from './fontes'

/** Cores da marca EXTRAFIX. */
export const XF = {
  preto: '#0B0B0C',
  superficie: '#111113',
  icone: '#18181b',
  borda: '#26262a',
  verde: '#39FF14',
  /** verde do "x" sobre fundo branco (legível) */
  verdeClaro: '#17A30A',
  branco: '#FFFFFF',
  suave: '#9A9AA2',
} as const

/** Ícone: o "+" verde (o mesmo do "+1 vendi" e do "+R$") num quadrado escuro. */
export function IconeExtrafix({ tamanho = 40, fundo = XF.icone, className = '' }: { tamanho?: number; fundo?: string; className?: string }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 100 100" aria-hidden className={`shrink-0 ${className}`}>
      <rect width="100" height="100" rx="26" fill={fundo} />
      <rect x="41" y="18" width="18" height="64" rx="9" fill={XF.verde} />
      <rect x="18" y="41" width="64" height="18" rx="9" fill={XF.verde} />
    </svg>
  )
}

/**
 * Logo "extrafix" com o x em verde. `sobre` = cor do fundo onde fica:
 * escuro (x neon) ou claro (x verde mais escuro, legível no branco).
 */
export function LogoExtrafix({ tamanho = 32, sobre = 'escuro', icone = true, className = '' }: { tamanho?: number; sobre?: 'escuro' | 'claro'; icone?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center ${className}`} style={{ gap: tamanho * 0.28 }} role="img" aria-label="Extrafix">
      {icone && <IconeExtrafix tamanho={Math.round(tamanho * 1.05)} fundo={sobre === 'claro' ? XF.preto : XF.icone} />}
      <span className={interTight.className} style={{ fontSize: tamanho, lineHeight: 1, fontWeight: 800, letterSpacing: '-0.045em' }} aria-hidden>
        e<span style={{ color: sobre === 'claro' ? XF.verdeClaro : XF.verde }}>x</span>trafix
      </span>
    </span>
  )
}
