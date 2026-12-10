'use client'

import { useState, useTransition } from 'react'
import { marcarPasso } from '@/app/v2/comecar/acoes'
import Icone from './Icone'

/** Marca à mão um passo que o sistema não enxerga (ou esconde o cartão do Hoje). */
export default function BotaoPasso({
  chave,
  valor = true,
  rotulo,
  className = 'b2-botao-2',
  icone = 'ok',
}: {
  chave: 'operacao' | 'links' | 'oculto'
  valor?: boolean
  rotulo: string
  className?: string
  icone?: 'ok' | 'fechar'
}) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={pendente}
        onClick={() => iniciar(async () => {
          const r = await marcarPasso(chave, valor)
          setErro('error' in r ? r.error : null)
        })}
        className={className}
      >
        <Icone nome={icone} tamanho={16} />
        {pendente ? 'Salvando…' : rotulo}
      </button>
      {erro && <span className="text-[12px] text-b2-alerta-texto" role="alert">{erro}</span>}
    </>
  )
}
