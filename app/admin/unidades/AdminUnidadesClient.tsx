'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { dataDaUnidade } from '@/lib/unidadesBM/regras'
import { vincularUnidade } from './actions'

type Linha = { barbearia: string; email: string; ate: string | null; origem: string; criado_em: string }

const ORIGEM: Record<string, string> = { compra: 'Comprada (R$ 67/ano)', vinculo: 'Conta juntada', admin: 'Dada pelo admin' }

export default function AdminUnidadesClient({ unidades }: { unidades: Linha[] }) {
  const router = useRouter()
  const [principal, setPrincipal] = useState('')
  const [unidade, setUnidade] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<string | null>(null)
  const [ocupado, start] = useTransition()

  function juntar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setFeito(null)
    if (!window.confirm(`Juntar a barbearia de ${unidade} no login ${principal}?\n\nNada é apagado: a conta ${unidade} continua entrando na barbearia dela.`)) return
    start(async () => {
      const r = await vincularUnidade(principal, unidade)
      if (!r.ok) return setErro(r.erro)
      setFeito(
        `${r.unidade.barbearia} agora é unidade de ${r.principal.email} (${r.principal.barbearia} é a principal). ${r.unidade.ate ? `Vale até ${dataDaUnidade(r.unidade.ate)}; depois renova por R$ 67/ano.` : 'Sem prazo (a conta era vitalícia).'}`
      )
      setUnidade('')
      router.refresh()
    })
  }

  return (
    <main className="bm-theme min-h-screen px-4 pb-16 pt-6 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <a href="/admin/vendas/ferramentas" className="inline-flex min-h-11 items-center text-sm font-semibold text-text-muted hover:text-text">← Demôi Fire</a>
        <h1 className="mt-2 font-serif text-3xl text-text">Juntar unidades</h1>
        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          Para quem comprou um acesso do BarberMeta para cada barbearia. A barbearia da outra conta vira unidade do login principal: o dono troca de uma para outra pelo menu. Nada é apagado. Se a conta antiga era anual, a unidade vale até a mesma data e depois renova por R$ 67/ano; se era vitalícia, fica sem prazo.
        </p>

        <form onSubmit={juntar} className="card mt-6 space-y-4 p-5 sm:p-6">
          <div>
            <label htmlFor="principal" className="text-sm font-semibold text-text">E-mail do login que vai ficar (principal)</label>
            <input id="principal" type="email" required value={principal} onChange={(e) => setPrincipal(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-text focus:border-primary focus:outline-none" />
          </div>
          <div>
            <label htmlFor="unidade" className="text-sm font-semibold text-text">E-mail da conta da outra barbearia</label>
            <input id="unidade" type="email" required value={unidade} onChange={(e) => setUnidade(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface-2 px-4 text-text focus:border-primary focus:outline-none" />
          </div>
          {erro && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm text-red-200">{erro}</p>}
          {feito && <p className="rounded-xl border border-emerald-400/40 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{feito}</p>}
          <button type="submit" disabled={ocupado} className="btn-primary min-h-11">{ocupado ? 'Juntando…' : 'Juntar no login principal'}</button>
        </form>

        <h2 className="mt-10 font-sans text-lg font-semibold text-text">Unidades extras ({unidades.length})</h2>
        {unidades.length === 0 ? (
          <p className="mt-2 text-sm text-text-muted">Nenhuma ainda.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border">
            {unidades.map((u, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate font-sans text-sm font-semibold text-text">{u.barbearia}</p>
                  <p className="truncate text-xs text-text-muted">{u.email}</p>
                </div>
                <p className="text-xs text-text-muted">{ORIGEM[u.origem] ?? u.origem} · {u.ate ? `até ${dataDaUnidade(u.ate)}` : 'sem prazo'}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
