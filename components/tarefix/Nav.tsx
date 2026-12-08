'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Logo } from './Logo'
import { BotaoAtualizar } from './BotaoAtualizar'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import MeusApps from '@/components/apps/MeusApps'
import type { AppsDaConta } from '@/lib/apps/regras'
import { SeletorUnidade, type UnidadeMenu } from './SeletorUnidade'
import { CAMPANHA_ATIVA as DEPOIMENTO_ATIVO } from '@/lib/depoimentos/regras'

const I_HOJE = { href: '/tarefix/painel', rotulo: 'Hoje', icone: 'M4 12l8-8 8 8M6 10v10h12V10' }
const I_MES = { href: '/tarefix/painel/mes', rotulo: 'Mês', icone: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z' }
const I_HIST = { href: '/tarefix/painel/historico', rotulo: 'Histórico', icone: 'M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8M3 3v5h5M12 7v5l4 2' }
const I_MENTORIA = { href: '/tarefix/painel/mentoria', rotulo: 'Mentoria', icone: 'M12 14l9-5-9-5-9 5 9 5zM12 14v7M5 11.5v4.5c0 1.5 3 3 7 3s7-1.5 7-3v-4.5' }
/** Acessos, aprovações e vendas ficam na Demôi Fire (a central do admin, no BarberMeta). */
const I_MENTORADOS = { href: '/admin/vendas/acessos', rotulo: 'Demôi Fire', icone: 'M12 2c1 3.5 5 6 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5.5.3 1.6 1 2.6 2 3 0-3 .5-5.5.5-8.5z' }
const I_AJUDA = { href: '/tarefix/painel/como-usar', rotulo: 'Como usar', icone: 'M12 22a10 10 0 100-20 10 10 0 000 20zM9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01' }
const I_MEU_DIA = { href: '/tarefix/painel/meu-dia', rotulo: 'Meu dia', icone: 'M12 3v2M12 19v2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4L7 17M17 7l1.4-1.4M12 16a4 4 0 100-8 4 4 0 000 8z' }
const I_VENDAS = { href: '/tarefix/painel/vendas', rotulo: 'EXTRAFIX', icone: 'M3 3v18h18M7 15l4-4 3 3 5-6' }
/** EXTRAFIX bloqueado (sem liberação do admin): cadeado no lugar do gráfico. */
const I_VENDAS_BLOQUEADO = { ...I_VENDAS, icone: 'M6 11h12a2 2 0 012 2v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6a2 2 0 012-2zM8 11V7a4 4 0 018 0v4' }
const I_UNIDADES = { href: '/tarefix/painel/unidades', rotulo: 'Unidades', icone: 'M3 21V10l5-4 5 4v11M6 21v-5h4v5M13 21h8V9l-4-3-2.5 2M16 13h2M16 17h2' }
/** Depoimento premiado (lib/depoimentos): some do menu quando a campanha for desligada. */
const I_DEPOIMENTO = { href: '/tarefix/painel/depoimento', rotulo: 'Ganhe 1 ano grátis', icone: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z' }
const DEPOIMENTO = DEPOIMENTO_ATIVO ? [I_DEPOIMENTO] : []
const I_MAIS = { href: '/tarefix/painel/mais', rotulo: 'Mais', icone: 'M5 12h.01M12 12h.01M19 12h.01' }
// Conta só EXTRAFIX (comprou só o plano de vendas): menu só do Extrafix
const X_HOJE = { href: '/tarefix/painel/vendas', rotulo: 'Hoje', icone: 'M4 12l8-8 8 8M6 10v10h12V10' }
const X_MES = { href: '/tarefix/painel/vendas/mes', rotulo: 'Mês', icone: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z' }
const X_PLANOS = { href: '/tarefix/painel/plano-vendas', rotulo: 'Planos', icone: 'M3 3v18h18M7 15l4-4 3 3 5-6' }
const X_CATALOGO = { href: '/tarefix/painel/vendas/catalogo', rotulo: 'Catálogo', icone: 'M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8zM7.5 7.5h.01' }
const X_COMO = { href: '/tarefix/painel/vendas/como-usar', rotulo: 'Como usar', icone: 'M12 22a10 10 0 100-20 10 10 0 000 20zM9.1 9a3 3 0 015.8 1c0 2-3 3-3 3M12 17h.01' }

export const ITENS = [
  I_HOJE,
  I_MES,
  I_HIST,
  { href: '/tarefix/painel/colaboradores', rotulo: 'Equipe', icone: 'M16 20v-1a4 4 0 00-4-4H8a4 4 0 00-4 4v1M10 11a4 4 0 100-8 4 4 0 000 8zM20 20v-1a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8' },
  { href: '/tarefix/painel/tarefas', rotulo: 'Tarefas', icone: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2' },
  { href: '/tarefix/painel/funcoes', rotulo: 'Funções', icone: 'M20 7H4a1 1 0 00-1 1v10a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1zM16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2' },
  { href: '/tarefix/painel/configuracoes', rotulo: 'Ajustes', icone: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z' },
]

function Icone({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  )
}

// Celular: 5 botões; Histórico, Funções, Avisos e Ajustes ficam em "Mais".
const ITENS_CELULAR = [I_HOJE, I_MEU_DIA, ITENS[3], ITENS[4], I_MAIS]
// Sem equipe (uso pessoal): Meu dia em primeiro, sem as telas de acompanhar equipe
const ITENS_CELULAR_SOLO = [I_MEU_DIA, ITENS[4], ITENS[3], I_MAIS]
const DENTRO_DE_MAIS = ['/tarefix/painel/mais', '/tarefix/painel/depoimento', '/tarefix/painel/mes', '/tarefix/painel/historico', '/tarefix/painel/funcoes', '/tarefix/painel/configuracoes', '/tarefix/painel/avisos', '/tarefix/painel/mentoria', '/tarefix/painel/como-usar', '/tarefix/painel/plano-vendas', '/tarefix/painel/vendas', '/tarefix/painel/unidades']

function ativo(pathname: string, href: string, soExtrafix = false) {
  if (soExtrafix) return href === X_HOJE.href ? pathname === href : pathname.startsWith(href)
  if (href === I_MAIS.href) return DENTRO_DE_MAIS.some((p) => pathname.startsWith(p))
  // módulo Plano de vendas: Hoje e Mês (/vendas) e Planos (/plano-vendas)
  if (href === I_VENDAS.href) return pathname.startsWith(href) || pathname.startsWith('/tarefix/painel/plano-vendas')
  return href === '/tarefix/painel' ? pathname === href : pathname.startsWith(href)
}

/** Sininho com contador de avisos não lidos. */
export function Sininho({ naoLidos }: { naoLidos: number }) {
  const pathname = usePathname() ?? ''
  const ativo = pathname.startsWith('/tarefix/painel/avisos')
  return (
    <Link
      href="/tarefix/painel/avisos"
      aria-label={naoLidos ? `Avisos: ${naoLidos} não lido${naoLidos > 1 ? 's' : ''}` : 'Avisos'}
      className={`relative flex h-11 w-11 items-center justify-center rounded-full transition hover:bg-tf-marca-clara ${ativo ? 'bg-tf-marca-clara text-tf-marca-texto' : 'text-tf-texto'}`}
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" />
      </svg>
      {naoLidos > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-tf-marca px-1 text-[11px] font-extrabold text-white">
          {naoLidos > 99 ? '99+' : naoLidos}
        </span>
      )}
    </Link>
  )
}

/** Barra inferior no celular; coluna lateral no desktop. */
export function Nav({
  nomeEmpresa,
  naoLidos,
  admin = false,
  equipe = true,
  extrafix = false,
  soExtrafix = false,
  apps = null,
  empresaId,
  unidades,
}: {
  nomeEmpresa: string
  naoLidos: number
  admin?: boolean
  equipe?: boolean
  extrafix?: boolean
  soExtrafix?: boolean
  apps?: AppsDaConta | null
  /** barbearia aberta + todas as do dono (principal e unidades): mostra o seletor */
  empresaId?: string
  unidades?: UnidadeMenu[]
}) {
  const pathname = usePathname() ?? ''
  const base = equipe ? [ITENS[0], I_MEU_DIA, ...ITENS.slice(1, 5), extrafix ? I_VENDAS : I_VENDAS_BLOQUEADO, ITENS[5], I_UNIDADES, ITENS[6]] : [I_MEU_DIA, ITENS[4], ITENS[3], I_UNIDADES, ITENS[6]]
  const itens = soExtrafix ? [X_HOJE, X_MES, X_PLANOS, X_CATALOGO, X_COMO, ITENS[3], I_UNIDADES, ITENS[6], ...DEPOIMENTO] : [...base, ...(admin ? [I_MENTORIA, I_MENTORADOS] : []), I_AJUDA, ...DEPOIMENTO]
  // Unidades no menu: "+ nova" para quem tem uma barbearia só; o total para quem tem várias
  const totalUnidades = unidades?.length ?? 0
  const celular = soExtrafix ? [X_HOJE, X_PLANOS, X_CATALOGO, ITENS[3], ITENS[6]] : equipe ? ITENS_CELULAR : ITENS_CELULAR_SOLO
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col overflow-y-auto border-r border-tf-borda bg-tf-card px-4 py-6 lg:flex">
        <div className="flex items-center justify-between pl-3">
          <Link href={soExtrafix ? X_HOJE.href : '/tarefix/painel'}>{soExtrafix ? <LogoExtrafix tamanho={24} sobre="claro" /> : <Logo className="text-3xl" />}</Link>
          <div className="flex items-center">
            <BotaoAtualizar className="hidden lg:flex" />
            <Sininho naoLidos={naoLidos} />
          </div>
        </div>
        {empresaId && unidades?.length ? (
          <div className="mt-2">
            <SeletorUnidade atualId={empresaId} unidades={unidades} />
          </div>
        ) : (
          <p className="mt-2 truncate px-3 text-sm text-tf-suave">{nomeEmpresa}</p>
        )}
        {/* Meus apps no topo, como no BarberMeta: BarberMeta, Tarefix e Extrafix com o mesmo login */}
        <div className="mt-6 border-b border-tf-borda pb-4">
          <MeusApps onde={soExtrafix ? 'extrafix' : 'tarefix'} tema="tf" tem={apps} />
        </div>
        <nav className="mt-4 flex flex-col gap-1">
          {itens.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className={`flex min-h-[48px] items-center gap-3 rounded-xl px-3 font-bold transition ${
                ativo(pathname, i.href, soExtrafix) ? 'bg-tf-marca-clara text-tf-marca-texto' : 'text-tf-suave hover:bg-tf-marca-clara/60'
              }`}
            >
              <Icone d={i.icone} />
              {i.rotulo}
              {i.href === I_UNIDADES.href && totalUnidades > 0 && (
                <span
                  className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-extrabold ${totalUnidades === 1 ? 'bg-tf-marca text-white' : 'bg-tf-marca-clara text-tf-marca-texto'}`}
                >
                  {totalUnidades === 1 ? '+ nova' : totalUnidades}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </aside>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-tf-borda bg-tf-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        {celular.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
              ativo(pathname, i.href, soExtrafix) ? 'text-tf-marca-texto' : 'text-tf-suave'
            }`}
          >
            <Icone d={i.icone} />
            {i.rotulo}
          </Link>
        ))}
      </nav>
    </>
  )
}
