'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { tirarPremio, resolverResgate } from '../acoes3'

export function BotaoTirarPremio({ id }: { id: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  return (
    <button type="button" disabled={pendente} aria-label="Tirar da loja" className="grid h-9 w-9 place-items-center rounded-full text-b2-fraco"
      onClick={() => { if (window.confirm('Tirar este prêmio da loja?')) iniciar(async () => { await tirarPremio(id); router.refresh() }) }}>
      <Icone nome="fechar" tamanho={16} />
    </button>
  )
}

export function BotoesResgate({ id }: { id: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const agir = (s: 'entregue' | 'recusado') => iniciar(async () => { await resolverResgate(id, s); router.refresh() })
  return (
    <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
      <button type="button" disabled={pendente} className="b2-botao min-h-[40px] text-[14px]" onClick={() => agir('entregue')}><Icone nome="ok" tamanho={16} />Entreguei</button>
      <button type="button" disabled={pendente} className="b2-botao-2 min-h-[40px] px-4 text-[14px]" onClick={() => { if (window.confirm('Recusar? Os pontos voltam para ele.')) agir('recusado') }}>Recusar</button>
    </div>
  )
}
