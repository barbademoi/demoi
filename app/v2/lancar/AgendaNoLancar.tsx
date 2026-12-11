'use client'

import { useRouter } from 'next/navigation'
import { AtualizarAgenda } from '@/components/bm2/AgendaServico'

/**
 * O botão do Agenda Serviço no Lançar. Depois de salvar, troca o endereço
 * (?atualizado=…) para a lista de baixo recomeçar com os números novos.
 */
export default function AgendaNoLancar({ ciclo }: { ciclo: { inicioIso: string; ateIso: string } }) {
  const router = useRouter()
  return (
    <AtualizarAgenda
      ciclo={ciclo}
      aoSalvar={() => router.replace(`/v2/lancar?atualizado=${Date.now()}`, { scroll: false })}
    />
  )
}
