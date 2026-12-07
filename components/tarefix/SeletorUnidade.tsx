'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PRECO_UNIDADE, paraDaTroca, reaisUnidade, urlDaUnidade } from '@/lib/tarefix/unidades'

export type UnidadeMenu = { id: string; nome: string; vencida?: boolean }

/**
 * Nome da barbearia aberta, com o menu para trocar de unidade, ver todas e
 * adicionar outra. Trocar usa <a> (navegação de verdade, sem prefetch): a rota
 * grava a unidade neste aparelho.
 */
export function SeletorUnidade({ atualId, unidades, compacto = false }: { atualId: string; unidades: UnidadeMenu[]; compacto?: boolean }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const pathname = usePathname() ?? ''
  const atual = unidades.find((u) => u.id === atualId) ?? unidades[0]
  const varias = unidades.length > 1
  const para = paraDaTroca(pathname)

  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent | TouchEvent) => {
      if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false)
    document.addEventListener('mousedown', fora)
    document.addEventListener('touchstart', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', fora)
      document.removeEventListener('touchstart', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberto])

  useEffect(() => setAberto(false), [pathname])

  if (!atual) return null
  return (
    <div ref={caixa} className={`relative min-w-0 ${compacto ? '' : 'px-1'}`}>
      <button
        type="button"
        onClick={() => setAberto((a) => !a)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={varias ? `Barbearia aberta: ${atual.nome}. Trocar de unidade` : `${atual.nome}. Adicionar outra unidade`}
        className={`flex min-h-[44px] max-w-full items-center gap-1 rounded-xl text-left transition hover:bg-tf-marca-clara/60 ${
          compacto ? 'px-2 text-sm text-tf-suave' : 'w-full px-2 text-sm text-tf-suave'
        }`}
      >
        <span className={`truncate ${varias ? 'font-bold text-tf-texto' : ''}`}>{atual.nome}</span>
        {/* uma barbearia só: o "+" mostra que dá para adicionar outra */}
        {!varias && (
          <span
            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-extrabold leading-none ${compacto ? 'bg-tf-marca text-white' : 'bg-tf-marca-clara text-tf-marca-texto'}`}
          >
            {compacto ? '+' : '+ unidade'}
          </span>
        )}
        <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 transition ${aberto ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {aberto && (
        <div
          role="menu"
          className={`absolute z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-tf-borda bg-tf-card shadow-xl ${compacto ? 'right-0' : 'left-0'}`}
        >
          <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-tf-suave">{varias ? 'Suas unidades' : 'Sua barbearia'}</p>
          <ul className="max-h-[50vh] overflow-y-auto">
            {unidades.map((u) => {
              const eAtual = u.id === atual.id
              return (
                <li key={u.id}>
                  <a
                    role="menuitem"
                    href={eAtual ? undefined : u.vencida ? '/tarefix/painel/unidades?renovar=1' : urlDaUnidade(u.id, para)}
                    onClick={eAtual ? () => setAberto(false) : undefined}
                    aria-current={eAtual ? 'true' : undefined}
                    className={`flex min-h-[48px] cursor-pointer items-center gap-3 px-4 font-bold ${eAtual ? 'text-tf-marca-texto' : 'text-tf-texto hover:bg-tf-marca-clara/60'}`}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center" aria-hidden>
                      {eAtual && (
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 12l5 5L20 7" />
                        </svg>
                      )}
                    </span>
                    <span className="truncate">{u.nome}</span>
                    {u.vencida && <span className="ml-auto shrink-0 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">Renovar</span>}
                  </a>
                </li>
              )
            })}
          </ul>
          <div className="border-t border-tf-borda">
            {varias && (
              <Link role="menuitem" href="/tarefix/painel/unidades" className="flex min-h-[48px] items-center gap-3 px-4 font-bold text-tf-texto hover:bg-tf-marca-clara/60">
                <svg viewBox="0 0 24 24" className="h-5 w-5 text-tf-suave" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
                </svg>
                Todas as unidades
              </Link>
            )}
            <Link role="menuitem" href="/tarefix/painel/unidades?nova=1" className="flex min-h-[48px] items-center gap-3 px-4 font-bold text-tf-marca-texto hover:bg-tf-marca-clara/60">
              <span className="w-5 text-center text-lg" aria-hidden>+</span>
              <span className="flex-1">Adicionar unidade</span>
              <span className="text-xs font-bold text-tf-suave">{reaisUnidade(PRECO_UNIDADE.app)}/ano</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
