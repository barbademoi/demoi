'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { reais } from '@/lib/bm2/formato'
import { salvarMetaFire } from './acoes'

/** Botão "Definir meta" que abre o campo da meta do mês, ali mesmo. */
export default function MetaFire({ meta, sugestao }: { meta: number | null; sugestao: number | null }) {
  const [aberto, setAberto] = useState(false)
  const [texto, setTexto] = useState(meta ? String(Math.round(meta)) : '')
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  const router = useRouter()

  function salvar(valor: string) {
    setErro(null)
    iniciar(async () => {
      const r = await salvarMetaFire(valor)
      if (!r.ok) setErro(r.erro)
      else {
        setAberto(false)
        router.refresh()
      }
    })
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-b2-sup2 px-3.5 text-[13px] font-semibold text-b2-ouro-texto ring-1 ring-b2-borda">
        <Icone nome={meta ? 'lapis' : 'metas'} tamanho={16} />
        {meta ? 'Mudar a meta' : 'Definir a meta do mês'}
      </button>
    )
  }

  return (
    <form
      className="mt-1 w-full space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        salvar(texto)
      }}
    >
      <label htmlFor="meta-fire" className="block text-[13px] font-semibold text-b2-suave">Meta de faturamento do mês</label>
      <span className="relative block">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-fraco">R$</span>
        <input
          id="meta-fire"
          inputMode="decimal"
          autoComplete="off"
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={sugestao ? String(Math.round(sugestao)) : '15000'}
          className="b2-campo b2-num !pl-9"
        />
      </span>
      {sugestao && !meta && <p className="text-[12px] text-b2-fraco">O mês passado fechou em {reais(sugestao)}.</p>}
      {erro && <p role="alert" className="text-[13px] text-b2-alerta-texto">{erro}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pendente} className="b2-botao min-h-[44px] flex-1 disabled:opacity-60">{pendente ? 'Salvando…' : 'Salvar'}</button>
        <button type="button" disabled={pendente} onClick={() => setAberto(false)} className="b2-botao-2 min-h-[44px]">Cancelar</button>
        {meta && (
          <button type="button" disabled={pendente} onClick={() => salvar('')} className="min-h-[44px] px-2 text-[13px] font-semibold text-b2-suave underline-offset-2 hover:underline">
            Tirar a meta
          </button>
        )}
      </div>
    </form>
  )
}
