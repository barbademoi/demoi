'use client'

import { useRef } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import Icone from '@/components/bm2/Icone'
import { adicionarAssinante, type Resultado } from '../acoes3'

function Enviar() {
  const { pending } = useFormStatus()
  return <button type="submit" className="b2-botao w-full" disabled={pending}><Icone nome="somar" tamanho={18} />{pending ? 'Salvando…' : 'Adicionar'}</button>
}

export default function FormAssinante({ hoje, equipe }: { hoje: string; equipe: { id: string; nome: string }[] }) {
  const form = useRef<HTMLFormElement>(null)
  const [estado, enviar] = useFormState(async (prev: Resultado | null, fd: FormData) => {
    const r = await adicionarAssinante(prev, fd)
    if (r.ok) form.current?.reset()
    return r
  }, null)
  return (
    <form ref={form} action={enviar} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold">Nome</span>
        <input name="nome" required maxLength={60} className="b2-campo" placeholder="Nome do cliente" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">WhatsApp</span>
          <input name="telefone" inputMode="tel" maxLength={20} className="b2-campo" placeholder="(11) 99999-9999" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Valor por mês</span>
          <input name="valor" inputMode="decimal" className="b2-campo b2-num" placeholder="R$ 99,90" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Plano (opcional)</span>
          <input name="plano" maxLength={40} className="b2-campo" placeholder="Corte + barba" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Última visita</span>
          <input type="date" name="ultima" defaultValue={hoje} max={hoje} className="b2-campo" />
        </label>
      </div>
      {equipe.length > 0 && (
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Barbeiro de costume (opcional)</span>
          <select name="barbeiro" className="b2-campo" defaultValue="">
            <option value="">Nenhum</option>
            {equipe.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
          </select>
        </label>
      )}
      {estado && <p role={estado.ok ? 'status' : 'alert'} className={`text-[13px] ${estado.ok ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{estado.ok ? estado.msg : estado.erro}</p>}
      <Enviar />
    </form>
  )
}
