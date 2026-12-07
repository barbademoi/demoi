import { IconeApp } from '@/components/apps/IconeApp'
import type { ItemCombo } from '@/lib/compra/combo'

/** Ícone de cada app do combo (a Brindoleta tem a roleta dela). */
export function IconeItem({ item, tamanho = 40 }: { item: ItemCombo; tamanho?: number }) {
  if (item !== 'brindoleta') return <IconeApp app={item} tamanho={tamanho} />
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="8" fill="#11110F" />
      <circle cx="16" cy="17" r="9" fill="none" stroke="#D8FF00" strokeWidth="2" />
      <path d="M16 8v18M7 17h18M9.6 10.6l12.8 12.8M22.4 10.6 9.6 23.4" stroke="#D8FF00" strokeWidth="1.3" opacity=".7" />
      <circle cx="16" cy="17" r="2.4" fill="#D8FF00" />
      <path d="M13.5 4.5h5L16 8z" fill="#D8FF00" />
    </svg>
  )
}
