'use client'

import { useState, useTransition } from 'react'
import { apagarClientes } from './acoes'

export default function ApagarClientes() {
  const [confirmar, setConfirmar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, iniciar] = useTransition()
  if (!confirmar) {
    return (
      <button type="button" className="text-[13px] font-semibold text-b2-alerta-texto underline-offset-2 hover:underline" onClick={() => setConfirmar(true)}>
        Apagar os dados dos clientes
      </button>
    )
  }
  return (
    <div className="rounded-xl bg-b2-sup2 p-3">
      <p className="text-[13px]">Apagar todas as visitas guardadas? Os números do mês não mudam. Para voltar a ter esta tela, suba de novo um relatório com o nome dos clientes.</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pendente}
          className="b2-botao-2 flex-1 !text-b2-alerta-texto"
          onClick={() => iniciar(async () => {
            const r = await apagarClientes()
            if (!r.ok) setErro(r.erro ?? 'Erro.')
            else setConfirmar(false)
          })}
        >
          {pendente ? 'Apagando…' : 'Apagar'}
        </button>
        <button type="button" className="b2-botao-2 flex-1" onClick={() => setConfirmar(false)}>Cancelar</button>
      </div>
      {erro && <p className="mt-2 text-[13px] text-b2-alerta-texto">{erro}</p>}
    </div>
  )
}
