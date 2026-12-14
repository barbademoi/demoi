'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icone, { type NomeIcone } from './Icone'

export interface MenuNav {
  lancar: boolean
  /** Turbo ligado: o botão do meio vira "Vender" */
  vender?: boolean
  recados: boolean
  naoVistos: number
}

/** Barra de baixo do barbeiro: Início, Feedbacks, Lançar ou Vender (dourado), Recados e Mais. */
export default function NavBarbeiro({ codigo, menu }: { codigo: string; menu: MenuNav }) {
  const pathname = usePathname() ?? ''
  const raiz = `/b2/${encodeURIComponent(codigo)}`
  // A retrospectiva é tela cheia (carrossel): sem a barra.
  if (pathname.includes('/retrospectiva')) return null

  const abas: { href: string; rotulo: string; icone: NomeIcone; centro?: boolean; aviso?: number }[] = [
    { href: raiz, rotulo: 'Início', icone: 'hoje' },
    { href: `${raiz}/feedbacks`, rotulo: 'Feedbacks', icone: 'estrela' },
    ...(menu.vender
      ? [{ href: `${raiz}/vendas`, rotulo: 'Vender', icone: 'foguete' as NomeIcone, centro: true }]
      : menu.lancar ? [{ href: `${raiz}/lancar`, rotulo: 'Lançar', icone: 'somar' as NomeIcone, centro: true }] : []),
    ...(menu.recados ? [{ href: `${raiz}/recados`, rotulo: 'Recados', icone: 'conversa' as NomeIcone, aviso: menu.naoVistos }] : []),
    { href: `${raiz}/mais`, rotulo: 'Mais', icone: 'mais' },
  ]
  const ativa = (href: string) => (href === raiz ? pathname === raiz || pathname === decodeURIComponent(raiz) : pathname.startsWith(href) || pathname.startsWith(decodeURIComponent(href)))

  return (
    <nav aria-label="Navegação" className="b2-nav fixed inset-x-0 bottom-0 z-40 border-t border-b2-borda">
      <ul className="mx-auto flex max-w-[560px] items-end justify-around px-2 pt-1.5">
        {abas.map((a) => {
          const on = ativa(a.href)
          if (a.centro) {
            return (
              <li key={a.href} className="-mt-5">
                <Link href={a.href} aria-current={on ? 'page' : undefined} className="flex flex-col items-center gap-1 px-2 pb-2">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl b2-metal-fundo text-b2-sobre-ouro">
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
                className={`relative flex min-w-[58px] flex-col items-center gap-1 px-2 pb-2 pt-1.5 ${on ? 'text-b2-ouro-texto' : 'text-b2-suave'}`}
              >
                <Icone nome={a.icone} tamanho={22} />
                <span className="text-[11px] font-semibold">{a.rotulo}</span>
                {!!a.aviso && a.aviso > 0 && (
                  <span className="b2-num absolute right-2 top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-b2-alerta px-1 text-[10px] font-bold text-white" aria-label={`${a.aviso} novos`}>
                    {a.aviso > 9 ? '9+' : a.aviso}
                  </span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
