'use client'

/**
 * Registrar à mão uma venda que não passou pelo checkout (consultoria paga no
 * Pix direto, mentoria no cartão da maquininha, etc.). Entra na central como
 * "Registrada à mão" e conta no faturamento do dia escolhido.
 */

import { useState, useTransition } from 'react'
import { FORMAS_MANUAIS, diaSP, reaisCurto } from '@/lib/centralVendas/regras'
import { registrarVendaManual } from './acoes'
import type { ProdutoAvulso } from './Produtos'

export default function RegistrarVenda({ sugestoes, avulsos }: { sugestoes: string[]; avulsos: ProdutoAvulso[] }) {
  const [aberto, setAberto] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const [produto, setProduto] = useState('')
  const [valor, setValor] = useState('')

  const escolherProduto = (nome: string) => {
    setProduto(nome)
    const p = avulsos.find((a) => a.nome === nome)
    if (p && !valor) setValor((p.preco_centavos / 100).toFixed(2).replace('.', ','))
  }

  const enviar = (fd: FormData) => {
    setErro(null)
    const nome = String(fd.get('produto') ?? '')
    iniciar(async () => {
      const r = await registrarVendaManual({
        produto: nome,
        produtoId: avulsos.find((a) => a.nome === nome)?.id,
        cliente: String(fd.get('cliente') ?? ''),
        email: String(fd.get('email') ?? ''),
        whatsapp: String(fd.get('whatsapp') ?? ''),
        valor: String(fd.get('valor') ?? ''),
        status: String(fd.get('status') ?? 'pago'),
        forma: String(fd.get('forma') ?? ''),
        dia: String(fd.get('dia') ?? ''),
        observacao: String(fd.get('observacao') ?? ''),
      })
      if (!r.ok) { setErro(r.erro); return }
      setOk(true)
      setProduto('')
      setValor('')
      setAberto(false)
      setTimeout(() => setOk(false), 4000)
    })
  }

  if (!aberto) {
    return (
      <div className="flex flex-col items-end gap-1">
        <button type="button" onClick={() => setAberto(true)} className="btn-primary !px-4 !py-2 text-sm">+ Registrar venda</button>
        {ok && <p className="text-xs text-emerald-300">Venda registrada.</p>}
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onClick={() => !pendente && setAberto(false)}>
      <form
        action={enviar}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-text">Registrar venda</h2>
            <p className="mt-1 text-xs text-text-muted">Para o que você vendeu fora do checkout: consultoria, mentoria, Pix direto.</p>
          </div>
          <button type="button" onClick={() => setAberto(false)} className="text-sm text-text-muted hover:text-text" aria-label="Fechar">✕</button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="text-xs font-semibold text-text-muted">O que foi vendido</span>
            <input name="produto" list="produtos-venda" required value={produto} onChange={(e) => escolherProduto(e.target.value)}
              placeholder="Ex.: Consultoria individual" className="input mt-1 w-full" autoComplete="off" />
            <datalist id="produtos-venda">
              {sugestoes.map((s) => <option key={s} value={s} />)}
            </datalist>
            {avulsos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {avulsos.map((a) => (
                  <button key={a.id} type="button" onClick={() => { setProduto(a.nome); setValor((a.preco_centavos / 100).toFixed(2).replace('.', ',')) }}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${produto === a.nome ? 'border-primary/60 bg-primary/10 text-text' : 'border-border text-text-muted hover:text-text'}`}>
                    {a.nome} · {reaisCurto(a.preco_centavos)}
                  </button>
                ))}
              </div>
            )}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">Valor (R$)</span>
              <input name="valor" required inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" className="input mt-1 w-full" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">Dia</span>
              <input name="dia" type="date" defaultValue={diaSP(new Date())} max={diaSP(new Date())} className="input mt-1 w-full" />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">Forma</span>
              <select name="forma" defaultValue="Pix" className="input mt-1 w-full">
                {FORMAS_MANUAIS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">Situação</span>
              <select name="status" defaultValue="pago" className="input mt-1 w-full">
                <option value="pago">Pago</option>
                <option value="pendente">Vai pagar</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-text-muted">Cliente</span>
            <input name="cliente" placeholder="Nome ou barbearia" className="input mt-1 w-full" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">WhatsApp</span>
              <input name="whatsapp" inputMode="tel" placeholder="(00) 00000-0000" className="input mt-1 w-full" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-text-muted">E-mail</span>
              <input name="email" type="email" placeholder="opcional" className="input mt-1 w-full" />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-semibold text-text-muted">Observação</span>
            <input name="observacao" placeholder="Ex.: 1ª parcela de 3" className="input mt-1 w-full" />
          </label>
        </div>

        {erro && <p className="mt-3 text-sm text-red-300">{erro}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setAberto(false)} className="btn-ghost">Cancelar</button>
          <button type="submit" disabled={pendente} className="btn-primary disabled:opacity-60">{pendente ? 'Salvando…' : 'Registrar'}</button>
        </div>
      </form>
    </div>
  )
}
