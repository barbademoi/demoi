'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icone, { type NomeIcone } from './Icone'

const ABAS: { href: string; rotulo: string; icone: NomeIcone; centro?: boolean }[] = [
  { href: '/v2', rotulo: 'Hoje', icone: 'hoje' },
  { href: '/v2/equipe', rotulo: 'Equipe', icone: 'equipe' },
  { href: '/v2/lancar', rotulo: 'Lançar', icone: 'somar', centro: true },
  { href: '/v2/metas', rotulo: 'Metas', icone: 'metas' },
  { href: '/v2/mais', rotulo: 'Mais', icone: 'mais' },
]

function ativa(pathname: string, href: string) {
  return href === '/v2' ? pathname === '/v2' : pathname === href || pathname.startsWith(`${href}/`)
}

/** Barra de baixo do dono: 4 abas e o Lançar dourado no meio. */
export default function NavDono() {
  const pathname = usePathname() ?? '/v2'
  return (
    <nav aria-label="Navegação" className="b2-nav fixed inset-x-0 bottom-0 z-40 border-t border-b2-borda">
      <ul className="mx-auto flex max-w-[560px] items-end justify-around px-2 pt-1.5">
        {ABAS.map((a) => {
          const on = ativa(pathname, a.href)
          if (a.centro) {
            return (
              <li key={a.href} className="-mt-5">
                <Link
                  href={a.href}
                  aria-current={on ? 'page' : undefined}
                  className="flex flex-col items-center gap-1 px-2 pb-2"
                >
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-b2-ouro text-b2-sobre-ouro shadow-[0_8px_24px_-6px_rgb(var(--b2-ouro)/0.55)]">
                    <Icone nome={a.icone} tamanho={26} />
                  </span>
                  <span className={`text-[11px] font-semibold ${on ? 'text-b2-ouro-texto' : 'text-b2-suave'}`}>{a.rotulo}</span>
                </Link>
              </li>
            )
          }
          return (
            <li key={a.href}>
              <Link
                href={a.href}
                aria-current={on ? 'page' : undefined}
                className={`flex min-w-[58px] flex-col items-center gap-1 px-2 pb-2 pt-1.5 ${on ? 'text-b2-ouro-texto' : 'text-b2-suave'}`}
              >
                <Icone nome={a.icone} tamanho={22} />
                <span className="text-[11px] font-semibold">{a.rotulo}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
