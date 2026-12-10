'use client'

/**
 * Seus produtos fora dos apps: consultoria individual, mentoria de 6 meses e o
 * que vier. Cada um ganha a página de pagamento /comprar/p/[slug] (InfinitePay,
 * lib/compra/avulso), aparece como atalho no "Registrar venda" e vira filtro
 * no painel assim que vende.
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
        checkout: fd.get('checkout') === 'on',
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
        <input type="checkbox" name="checkout" defaultChecked={p?.checkout ?? true} className="h-4 w-4 accent-[rgb(var(--fire-marca))]" />
        Página de pagamento (Pix ou cartão pela InfinitePay)
      </label>
      <label className="flex items-center gap-2 text-sm text-text">
        <input type="checkbox" name="ativo" defaultChecked={p?.ativo ?? true} className="h-4 w-4 accent-[rgb(var(--fire-marca))]" />
        Ativo (desmarque para arquivar: sai da venda e do Registrar venda)
      </label>
      {erro && <p className="text-sm text-red-300">{erro}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={aoFechar} className="btn-ghost">Cancelar</button>
        <button type="submit" disabled={pendente} className="btn-primary disabled:opacity-60">{pendente ? 'Salvando…' : 'Salvar'}</button>
      </div>
    </form>
  )
}

function LinkPagamento({ p }: { p: ProdutoAvulso }) {
  const [copiado, setCopiado] = useState(false)
  if (!p.ativo || !p.checkout) return null
  const url = `https://www.barbermeta.com.br/comprar/p/${p.slug}`
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch { /* sem permissão: o link continua visível para copiar à mão */ }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <a href={`/comprar/p/${p.slug}`} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-xs text-primary underline">
        barbermeta.com.br/comprar/p/{p.slug}
      </a>
      <button type="button" onClick={copiar} className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold text-text-muted hover:text-text">
        {copiado ? 'Copiado!' : 'Copiar link'}
      </button>
    </div>
  )
}

export default function Produtos({ produtos }: { produtos: ProdutoAvulso[] }) {
  const [editando, setEditando] = useState<string | 'novo' | null>(null)
  return (
    <div className="fire-painel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-text">Seus produtos fora dos apps</h2>
          <p className="mt-0.5 text-xs text-text-muted">Consultoria, mentoria e o que vier: cada um ganha uma página de pagamento (Pix ou cartão) e a venda entra aqui sozinha, com aviso no celular.</p>
        </div>
        {editando !== 'novo' && (
          <button type="button" onClick={() => setEditando('novo')} className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-text-muted hover:text-text">
            + Novo produto
          </button>
        )}
      </div>
      {editando === 'novo' && <Formulario aoFechar={() => setEditando(null)} />}
      {produtos.length === 0 && editando !== 'novo' ? (
        <p className="mt-3 text-sm text-text-muted">Nenhum ainda. Cadastre a consultoria individual e a mentoria: cada uma ganha o link de pagamento para mandar no WhatsApp.</p>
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
                  <LinkPagamento p={p} />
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
