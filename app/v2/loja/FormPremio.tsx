'use client'

import { useRef } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import Icone from '@/components/bm2/Icone'
import { criarPremio, type Resultado } from '../acoes3'

function Enviar() {
  const { pending } = useFormStatus()
  return <button type="submit" className="b2-botao shrink-0 px-4" disabled={pending}><Icone nome="somar" tamanho={18} />{pending ? '…' : 'Pôr na loja'}</button>
}

export default function FormPremio() {
  const form = useRef<HTMLFormElement>(null)
  const [estado, enviar] = useFormState(async (prev: Resultado | null, fd: FormData) => {
    const r = await criarPremio(prev, fd)
    if (r.ok) form.current?.reset()
    return r
  }, null)
  return (
    <form ref={form} action={enviar} className="space-y-2">
      <p className="text-[13px] font-semibold">Novo prêmio</p>
      <input name="nome" required maxLength={50} className="b2-campo" placeholder="Ex.: Folga no sábado" aria-label="Nome do prêmio" />
      <div className="flex gap-2">
        <input name="pontos" required inputMode="numeric" className="b2-campo b2-num" placeholder="Pontos (ex.: 300)" aria-label="Pontos" />
        <Enviar />
      </div>
      {estado && <p role={estado.ok ? 'status' : 'alert'} className={`text-[13px] ${estado.ok ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{estado.ok ? estado.msg : estado.erro}</p>}
    </form>
  )
}
