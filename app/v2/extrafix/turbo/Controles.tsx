'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ligarTurboV2, trocarServicoV2 } from './acoes'

export function BotaoLigar() {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <div>
      <button
        type="button"
        disabled={pendente}
        className="b2-botao mt-4 w-full"
        onClick={() =>
          iniciar(async () => {
            setErro(null)
            const r = await ligarTurboV2()
            if (!r.ok) setErro(r.erro)
            else router.refresh()
          })
        }
      >
        {pendente ? 'Ligando…' : 'Ligar o Turbo a partir de hoje'}
      </button>
      {erro && <p className="mt-2 text-[13px] text-b2-alerta-texto" role="alert">{erro}</p>}
    </div>
  )
}

export function EscolherServico({
  catalogoId,
  extra,
  atual,
  servicos,
}: {
  catalogoId: string
  extra: string
  atual: string | null
  servicos: { chave: string; nome: string; pontos: number }[]
}) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [valor, setValor] = useState(atual ?? '')
  const [erro, setErro] = useState(false)
  // serviço que saiu da campanha deste mês: continua na lista para não sumir da escolha
  const fora = atual && !servicos.some((s) => s.chave === atual)
  return (
    <>
      <select
        value={valor}
        disabled={pendente}
        aria-label={`Em que serviço da campanha ${extra} pontua`}
        className="mt-1.5 min-h-[40px] w-full rounded-lg border border-b2-borda bg-b2-sup2 px-2 text-[13px] text-b2-texto"
        onChange={(e) => {
          const novo = e.target.value
          setValor(novo)
          iniciar(async () => {
            const r = await trocarServicoV2(catalogoId, novo || null)
            setErro(!r.ok)
            if (r.ok) router.refresh()
          })
        }}
      >
        <option value="">Não pontua</option>
        {fora && <option value={atual!}>(serviço de outro mês)</option>}
        {servicos.map((s) => (
          <option key={s.chave} value={s.chave}>
            {s.nome} · {s.pontos} pts
          </option>
        ))}
      </select>
      {erro && <p className="mt-1 text-[12px] text-b2-alerta-texto">Não salvou. Tente de novo.</p>}
    </>
  )
}
