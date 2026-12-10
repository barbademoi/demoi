'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

export const ABAS_FIRE = [
  { href: '/v2/fire', rotulo: 'Painel' },
  { href: '/v2/fire/geral', rotulo: 'Visão geral' },
  { href: '/v2/fire/lista', rotulo: 'Vendas' },
  { href: '/v2/fire/pagamentos', rotulo: 'Pagamentos' },
  { href: '/v2/fire/acessos', rotulo: 'Acessos' },
  { href: '/v2/fire/depoimentos', rotulo: 'Depoimentos' },
  { href: '/v2/fire/links', rotulo: 'Links' },
  { href: '/v2/fire/custos', rotulo: 'Lucro e custos' },
  { href: '/v2/fire/produtos', rotulo: 'Produtos' },
  { href: '/v2/fire/ferramentas', rotulo: 'Ferramentas' },
] as const

function ativa(href: string, caminho: string): boolean {
  if (href === '/v2/fire') return caminho === href
  // o Admin 2 abre pela aba Ferramentas
  if (href === '/v2/fire/ferramentas') return caminho.startsWith(href) || caminho.startsWith('/v2/fire/bm2')
  return caminho === href || caminho.startsWith(`${href}/`)
}

/** As abas da Demôi Fire no 2.0: uma linha de botões que rola de lado. */
export default function AbasFire() {
  const caminho = usePathname() ?? ''
  const lista = useRef<HTMLUListElement>(null)

  // deixa a aba aberta à vista no celular
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>('[aria-current="page"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [caminho])

  return (
    <nav aria-label="Seções da Demôi Fire" className="mb-2">
      <ul ref={lista} className="flex gap-2 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:none] lg:gap-1.5">
        {ABAS_FIRE.map((a) => {
          const on = ativa(a.href, caminho)
          return (
            <li key={a.href} className="shrink-0">
              <Link
                href={a.href}
                aria-current={on ? 'page' : undefined}
                className={`inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition lg:min-h-[36px] lg:px-3 lg:text-[13px] ${
                  on ? 'b2-metal-fundo text-b2-sobre-ouro' : 'bg-b2-sup2 text-b2-suave ring-1 ring-b2-borda hover:text-b2-texto'
                }`}
              >
                {a.rotulo}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
