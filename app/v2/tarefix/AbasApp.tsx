'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

type Aba = { href: string; rotulo: string; contador?: number }

const T = '/v2/tarefix'
const X = '/v2/extrafix'

function abasTarefix({ equipe, admin, naoLidos }: { equipe: boolean; admin: boolean; naoLidos: number }): Aba[] {
  const avisos = { href: `${T}/avisos`, rotulo: 'Avisos', contador: naoLidos }
  const fim = [avisos, { href: `${T}/unidades`, rotulo: 'Unidades' }, { href: `${T}/configuracoes`, rotulo: 'Ajustes' }, { href: `${T}/como-usar`, rotulo: 'Como usar' }]
  // sem equipe (uso pessoal): o Meu dia na frente, sem as telas de acompanhar a equipe
  if (!equipe) return [{ href: `${T}/meu-dia`, rotulo: 'Meu dia' }, { href: `${T}/tarefas`, rotulo: 'Tarefas' }, { href: `${T}/colaboradores`, rotulo: 'Equipe' }, ...fim]
  return [
    { href: T, rotulo: 'Hoje' },
    { href: `${T}/meu-dia`, rotulo: 'Meu dia' },
    { href: `${T}/mes`, rotulo: 'Mês' },
    { href: `${T}/historico`, rotulo: 'Histórico' },
    { href: `${T}/colaboradores`, rotulo: 'Equipe' },
    { href: `${T}/tarefas`, rotulo: 'Tarefas' },
    { href: `${T}/funcoes`, rotulo: 'Funções' },
    ...(admin ? [{ href: `${T}/mentoria`, rotulo: 'Mentoria' }] : []),
    ...fim,
  ]
}

function abasExtrafix({ soExtrafix, naoLidos }: { soExtrafix: boolean; naoLidos: number }): Aba[] {
  const vendas: Aba[] = [
    { href: X, rotulo: 'Hoje' },
    { href: `${X}/mes`, rotulo: 'Mês' },
    { href: `${X}/planos`, rotulo: 'Planos' },
    { href: `${X}/catalogo`, rotulo: 'Catálogo' },
    { href: `${X}/turbo`, rotulo: 'Pontos' },
  ]
  // conta só Extrafix: a equipe, as unidades e os ajustes também ficam aqui
  const daConta: Aba[] = soExtrafix
    ? [
        { href: `${T}/colaboradores`, rotulo: 'Equipe' },
        { href: `${T}/avisos`, rotulo: 'Avisos', contador: naoLidos },
        { href: `${T}/unidades`, rotulo: 'Unidades' },
        { href: `${T}/configuracoes`, rotulo: 'Ajustes' },
      ]
    : []
  return [...vendas, ...daConta, { href: `${X}/como-usar`, rotulo: 'Como usar' }]
}

function ativa(href: string, caminho: string): boolean {
  if (href === T || href === X) return caminho === href
  if (href === `${X}/como-usar`) return caminho.startsWith(href) || caminho.startsWith(`${X}/como-montar`)
  return caminho === href || caminho.startsWith(`${href}/`)
}

/** As abas das Tarefas ou do Turbo de Vendas no 2.0: uma linha de botões que rola de lado. */
export default function AbasApp({
  app,
  equipe,
  admin,
  soExtrafix,
  naoLidos,
}: {
  app: 'tarefix' | 'extrafix'
  equipe: boolean
  admin: boolean
  soExtrafix: boolean
  naoLidos: number
}) {
  const caminho = usePathname() ?? ''
  const lista = useRef<HTMLUListElement>(null)
  const abas = app === 'extrafix' || soExtrafix ? abasExtrafix({ soExtrafix, naoLidos }) : abasTarefix({ equipe, admin, naoLidos })

  // deixa a aba aberta à vista no celular
  useEffect(() => {
    const el = lista.current?.querySelector<HTMLElement>('[aria-current="page"]')
    el?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [caminho])

  return (
    <nav aria-label={app === 'extrafix' || soExtrafix ? 'Seções do Turbo de Vendas' : 'Seções das Tarefas'} className="mb-2">
      <ul ref={lista} className="flex gap-2 overflow-x-auto px-4 pb-2 pt-1 [scrollbar-width:none] lg:flex-wrap lg:gap-1.5">
        {abas.map((a) => {
          const on = ativa(a.href, caminho)
          return (
            <li key={a.href} className="shrink-0">
              <Link
                href={a.href}
                aria-current={on ? 'page' : undefined}
                className={`inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition lg:min-h-[36px] lg:px-3 lg:text-[13px] ${
                  on ? 'b2-metal-fundo text-b2-sobre-ouro' : 'bg-b2-sup2 text-b2-suave ring-1 ring-b2-borda hover:text-b2-texto'
                }`}
              >
                {a.rotulo}
                {a.contador ? (
                  <span
                    className={`grid min-w-[20px] place-items-center rounded-full px-1.5 text-[11px] font-bold leading-5 ${on ? 'bg-black/20 text-b2-sobre-ouro' : 'bg-b2-ouro text-b2-sobre-ouro'}`}
                    aria-label={`${a.contador} não lido${a.contador > 1 ? 's' : ''}`}
                  >
                    {a.contador > 99 ? '99+' : a.contador}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
