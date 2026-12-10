'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export const ABAS = [
  { href: '/admin/vendas', rotulo: 'Visão geral' },
  { href: '/admin/vendas/lista', rotulo: 'Vendas' },
  { href: '/admin/vendas/pagamentos', rotulo: 'Pagamentos' },
  { href: '/admin/vendas/acessos', rotulo: 'Acessos' },
  { href: '/admin/vendas/depoimentos', rotulo: 'Depoimentos' },
  { href: '/admin/vendas/links', rotulo: 'Links' },
  { href: '/admin/vendas/custos', rotulo: 'Lucro e custos' },
  { href: '/admin/vendas/produtos', rotulo: 'Produtos' },
  { href: '/admin/vendas/ferramentas', rotulo: 'Ferramentas' },
] as const

/** As abas da Central: uma linha que rola de lado no celular. */
export default function Abas({ caminho: forcado }: { caminho?: string }) {
  const atual = usePathname()
  const caminho = forcado ?? atual
  return (
    <nav aria-label="Seções da central" className="mx-auto max-w-6xl px-4">
      <ul className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]">
        {ABAS.map((a) => {
          const ativa = a.href === '/admin/vendas' ? caminho === a.href : caminho?.startsWith(a.href)
          return (
            <li key={a.href} className="shrink-0">
              <Link
                href={a.href}
                aria-current={ativa ? 'page' : undefined}
                className={`relative block whitespace-nowrap px-3 py-2.5 text-sm font-semibold transition-colors ${
                  ativa ? 'text-fire-texto' : 'text-fire-suave hover:text-fire-texto'
                }`}
              >
                {a.rotulo}
                {ativa && (
                  <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-fire-marca-forte via-fire-marca to-fire-marca-clara shadow-[0_0_12px_rgb(var(--fire-marca)/0.8)]" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
