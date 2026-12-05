'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Erro, Modal, useAcao } from '@/components/tarefix/ui'
import { excluirVendaDono, lancarVendaDono } from '@/app/tarefix/painel/vendas/acoesCorrecao'

/** Dono: tirar uma venda marcada por engano (o barbeiro é avisado). */
export function ExcluirVenda({ id, descricao }: { id: string; descricao: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <button
      type="button"
      disabled={pendente}
      title={erro ?? 'Tirar esta venda'}
      aria-label={`Tirar a venda: ${descricao}`}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-black disabled:opacity-50 ${erro ? 'border-[#B54708] text-[#B54708]' : 'border-tf-borda text-tf-suave'}`}
      onClick={() => {
        if (!window.confirm(`Tirar esta venda?\n\n${descricao}\n\nSai do total e da comissão. O barbeiro é avisado no celular.`)) return
        iniciar(async () => {
          try {
            const r = await excluirVendaDono(id)
            if (!r.ok) {
              setErro(r.erro)
              window.alert(r.erro)
            } else router.refresh()
          } catch {
            setErro('Sem conexão')
            window.alert('Sem conexão. Tente de novo.')
          }
        })
      }}
    >
      {pendente ? '…' : '✕'}
    </button>
  )
}

/** Dono: lançar uma venda que o barbeiro esqueceu de marcar. */
export function LancarVenda({ colaborador, itens, min, max }: { colaborador: { id: string; nome: string }; itens: { id: string; titulo: string }[]; min: string; max: string }) {
  const router = useRouter()
  const [aberto, setAberto] = useState(false)
  const [itemId, setItemId] = useState('')
  const [data, setData] = useState(max)
  const [assinante, setAssinante] = useState(false)
  const acao = useAcao()
  const primeiro = colaborador.nome.split(' ')[0]
  if (!itens.length) return null
  return (
    <>
      <button type="button" className="min-h-[40px] px-2 text-sm font-bold text-tf-marca-texto underline" onClick={() => setAberto(true)}>
        + Lançar venda
      </button>
      <Modal aberto={aberto} aoFechar={() => !acao.pendente && setAberto(false)} titulo={`Lançar venda de ${primeiro}`}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            acao.rodar(
              () => lancarVendaDono(colaborador.id, itemId, data, assinante),
              () => {
                setAberto(false)
                setItemId('')
                setAssinante(false)
                router.refresh()
              },
            )
          }}
        >
          <div>
            <label className="tf-rotulo" htmlFor={`lv-item-${colaborador.id}`}>
              Serviço ou produto
            </label>
            <select id={`lv-item-${colaborador.id}`} className="tf-campo" value={itemId} onChange={(e) => setItemId(e.target.value)} required>
              <option value="">Escolha…</option>
              {itens.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.titulo}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="tf-rotulo" htmlFor={`lv-data-${colaborador.id}`}>
              Dia da venda
            </label>
            <input id={`lv-data-${colaborador.id}`} type="date" className="tf-campo max-w-[200px]" min={min} max={max} value={data} onChange={(e) => setData(e.target.value)} required />
          </div>
          <label className="flex min-h-[44px] items-center gap-3 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5" checked={assinante} onChange={(e) => setAssinante(e.target.checked)} />
            Cliente assinante do clube (entra com o desconto do clube)
          </label>
          <p className="text-sm text-tf-suave">Entra com o preço e a comissão do Catálogo de hoje. {primeiro} é avisado no celular e vê no extrato como “pelo dono”.</p>
          <Erro texto={acao.erro} />
          <button type="submit" className="tf-botao w-full" disabled={acao.pendente || !itemId}>
            {acao.pendente ? 'Lançando…' : 'Lançar venda'}
          </button>
        </form>
      </Modal>
    </>
  )
}
