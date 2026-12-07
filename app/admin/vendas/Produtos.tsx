'use client'

/**
 * Seus produtos fora dos apps: consultoria individual, mentoria de 6 meses e o
 * que vier. Ficam aqui o nome e o preço; eles aparecem como atalho no
 * "Registrar venda" e viram filtro no painel assim que vendem.
 */

import { useState, useTransition } from 'react'
import { reaisCurto } from '@/lib/centralVendas/regras'
import { salvarProdutoAvulso } from './acoes'

export interface ProdutoAvulso {
  id: string
  slug: string
  nome: string
  descricao: string
  preco_centavos: number
  checkout: boolean
  ativo: boolean
}

function Formulario({ p, aoFechar }: { p?: ProdutoAvulso; aoFechar: () => void }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const enviar = (fd: FormData) => {
    setErro(null)
    iniciar(async () => {
      const r = await salvarProdutoAvulso({
        id: p?.id,
        nome: String(fd.get('nome') ?? ''),
        slug: p?.slug,
        descricao: String(fd.get('descricao') ?? ''),
        preco: String(fd.get('preco') ?? ''),
        checkout: p?.checkout ?? true,
        ativo: fd.get('ativo') === 'on',
      })
      if (!r.ok) setErro(r.erro)
      else aoFechar()
    })
  }
  return (
    <form action={enviar} className="mt-3 space-y-3 rounded-xl border border-border p-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="block">
          <span className="text-xs font-semibold text-text-muted">Nome</span>
          <input name="nome" required defaultValue={p?.nome} placeholder="Ex.: Mentoria de 6 meses" className="input mt-1 w-full" />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-text-muted">Preço (R$)</span>
          <input name="preco" required inputMode="decimal" defaultValue={p ? (p.preco_centavos / 100).toFixed(2).replace('.', ',') : ''} placeholder="0,00" className="input mt-1 w-full" />
        </label>
      </div>
      <label className="block">
        <span className="text-xs font-semibold text-text-muted">Descrição (opcional)</span>
        <input name="descricao" defaultValue={p?.descricao} placeholder="O que a pessoa recebe" className="input mt-1 w-full" />
      </label>
      <label className="flex items-center gap-2 text-sm text-text">
        <input type="checkbox" name="ativo" defaultChecked={p?.ativo ?? true} className="h-4 w-4 accent-[#2563EB]" />
        Ativo (aparece no Registrar venda)
      </label>
      {erro && <p className="text-sm text-red-300">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={aoFechar} className="btn-ghost">Cancelar</button>
        <button type="submit" disabled={pendente} className="btn-primary disabled:opacity-60">{pendente ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  )
}

export default function Produtos({ produtos }: { produtos: ProdutoAvulso[] }) {
  const [editando, setEditando] = useState<string | 'novo' | null>(null)
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-text">Seus produtos fora dos apps</h2>
          <p className="mt-0.5 text-xs text-text-muted">Consultoria, mentoria e o que vier. Os apps (Tarefix, Extrafix, BarberMeta) já entram sozinhos.</p>
        </div>
        {editando !== 'novo' && (
          <button type="button" onClick={() => setEditando('novo')} className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-text-muted hover:text-text">
            + Novo produto
          </button>
        )}
      </div>
      {editando === 'novo' && <Formulario aoFechar={() => setEditando(null)} />}
      {produtos.length === 0 && editando !== 'novo' ? (
        <p className="mt-3 text-sm text-text-muted">Nenhum ainda. Cadastre a consultoria individual e a mentoria para registrar as vendas com um toque.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border/60">
          {produtos.map((p) => (
            <li key={p.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`truncate text-sm font-semibold ${p.ativo ? 'text-text' : 'text-text-muted'}`}>
                    {p.nome}{!p.ativo && <span className="ml-2 text-xs font-normal">(arquivado)</span>}
                  </p>
                  {p.descricao && <p className="mt-0.5 truncate text-xs text-text-muted">{p.descricao}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-sm font-bold tabular-nums text-text">{reaisCurto(p.preco_centavos)}</span>
                  <button type="button" onClick={() => setEditando(editando === p.id ? null : p.id)} className="text-xs font-semibold text-text-muted underline hover:text-text">
                    Editar
                  </button>
                </div>
              </div>
              {editando === p.id && <Formulario p={p} aoFechar={() => setEditando(null)} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
