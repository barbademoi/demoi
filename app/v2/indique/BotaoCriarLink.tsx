'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { criarLinkIndicacao } from '../acoes3'

export default function BotaoCriarLink() {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <>
      <button type="button" className="b2-botao mt-3 w-full" disabled={pendente}
        onClick={() => iniciar(async () => { const r = await criarLinkIndicacao(); if (r.ok) router.refresh(); else setErro(r.erro) })}>
        <Icone nome="link" tamanho={18} />{pendente ? 'Criando…' : 'Criar meu link'}
      </button>
      {erro && <p role="alert" className="mt-2 text-[13px] text-b2-alerta-texto">{erro}</p>}
    </>
  )
}
