'use client'

/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Icone, { type NomeIcone } from './Icone'
import { NOME_TAREFAS, NOME_TURBO } from '@/lib/bm2/nomesApps'

type Aba = { href: string; rotulo: string; icone: NomeIcone; centro?: boolean }

const ABAS: Aba[] = [
  { href: '/v2', rotulo: 'Hoje', icone: 'hoje' },
  { href: '/v2/gerente', rotulo: 'Gerente', icone: 'conversa' },
  { href: '/v2/lancar', rotulo: 'Lançar', icone: 'somar', centro: true },
  { href: '/v2/equipe', rotulo: 'Equipe', icone: 'equipe' },
  { href: '/v2/mais', rotulo: 'Mais', icone: 'mais' },
]

/** Menu lateral (computador): as mesmas abas e os atalhos que no celular ficam no Mais. */
const LATERAL: { titulo?: string; itens: Aba[] }[] = [
  {
    itens: [
      { href: '/v2', rotulo: 'Hoje', icone: 'hoje' },
      { href: '/v2/gerente', rotulo: 'Gerente', icone: 'conversa' },
      { href: '/v2/equipe', rotulo: 'Equipe', icone: 'equipe' },
      { href: '/v2/metas', rotulo: 'Metas', icone: 'metas' },
      { href: '/v2/financeiro', rotulo: 'Financeiro', icone: 'dinheiro' },
      { href: '/v2/clientes', rotulo: 'Clientes', icone: 'estrela' },
      { href: '/v2/clientes/mensagens', rotulo: 'Mensagens', icone: 'enviar' },
      { href: '/v2/mais', rotulo: 'Mais ferramentas', icone: 'mais' },
    ],
  },
  {
    titulo: 'Campanha, vendas e rotina',
    itens: [
      { href: '/v2/campanha', rotulo: 'Campanha de pontos', icone: 'trofeu' },
      { href: '/v2/pontos', rotulo: 'Pontos da equipe', icone: 'grafico' },
      { href: '/v2/extrafix', rotulo: NOME_TURBO, icone: 'foguete' },
      { href: '/v2/tarefix', rotulo: NOME_TAREFAS, icone: 'missao' },
    ],
  },
  {
    titulo: 'Sua barbearia',
    itens: [
      { href: '/v2/comecar', rotulo: 'Primeiros passos', icone: 'brilho' },
      { href: '/v2/ajustes', rotulo: 'Configurações', icone: 'ajustes' },
      { href: '/v2/como-usar', rotulo: 'Como usar', icone: 'ajuda' },
    ],
  },
]

function ativa(pathname: string, href: string) {
  return href === '/v2' ? pathname === '/v2' : pathname === href || pathname.startsWith(`${href}/`)
}

/**
 * Navegação do dono. No celular: barra de baixo com 4 abas e o Lançar dourado
 * no meio. No computador (lg): menu lateral fixo, com o Lançar no topo.
 */
export default function NavDono({ fire = false }: { fire?: boolean }) {
  const pathname = usePathname() ?? '/v2'
  // Demôi Fire: só o admin da plataforma (o layout confere no servidor).
  const grupos = fire
    ? [LATERAL[0], { titulo: 'Demôi Fire', itens: [{ href: '/v2/fire', rotulo: 'Vendas e lucro', icone: 'fogo' as NomeIcone }] }, ...LATERAL.slice(1)]
    : LATERAL
  return (
    <>
      <nav aria-label="Navegação" className="b2-nav fixed inset-x-0 bottom-0 z-40 border-t border-b2-borda lg:hidden">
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

      <nav aria-label="Menu" className="b2-lateral fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-b2-borda lg:flex">
        <Link href="/v2" className="flex items-center gap-2.5 px-5 pb-5 pt-6">
          <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="" width={34} height={34} className="b2-so-escuro h-[34px] w-[34px]" />
          <img src="/marca/barbermeta-simbolo-fundo-claro.svg" alt="" width={34} height={34} className="b2-so-claro h-[34px] w-[34px]" />
          <span className="leading-tight">
            <span className="b2-titulo block text-[17px] font-bold">BarberMeta</span>
            <span className="block text-[12px] font-semibold text-b2-ouro-texto">2.0</span>
          </span>
        </Link>
        <div className="px-4 pb-4">
          <Link href="/v2/lancar" aria-current={ativa(pathname, '/v2/lancar') ? 'page' : undefined} className="b2-botao w-full">
            <Icone nome="somar" tamanho={20} />
            Lançar
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          {grupos.map((g, i) => (
            <div key={i}>
              <div className={i > 0 ? 'mt-5' : ''}>
                {g.titulo && <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-b2-fraco">{g.titulo}</p>}
                <ul className="space-y-0.5">
                  {g.itens.map((a) => {
                    // Um item mais específico do grupo aberto (Clientes → Mensagens) acende só ele.
                    const on = ativa(pathname, a.href) && !g.itens.some((o) => o.href !== a.href && o.href.startsWith(`${a.href}/`) && ativa(pathname, o.href))
                    return (
                      <li key={a.href}>
                        <Link
                          href={a.href}
                          aria-current={on ? 'page' : undefined}
                          className={`flex min-h-[42px] items-center gap-3 rounded-xl px-3 text-[14px] font-semibold transition-colors ${
                            on ? 'bg-b2-ouro/10 text-b2-ouro-texto' : 'text-b2-suave hover:bg-b2-sup2 hover:text-b2-texto'
                          }`}
                        >
                          <Icone nome={a.icone} tamanho={19} />
                          {a.rotulo}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </nav>
    </>
  )
}
