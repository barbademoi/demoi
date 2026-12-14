'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'

const MAX_BYTES = 4_300_000
const ACEITA = '.xlsx,.csv,.txt,.pdf,.html,.htm,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type Resultado = { contatos: number; novos: number; atualizados: number; semTelefone: number; repetidos: number }

/** Sobe a lista de clientes com telefone exportada do sistema. */
export default function SubirTelefones({ principal = false }: { principal?: boolean }) {
  const entrada = useRef<HTMLInputElement>(null)
  const router = useRouter()
  const [lendo, setLendo] = useState(false)
  const [res, setRes] = useState<Resultado | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(lista: FileList | null) {
    const a = lista?.[0]
    if (entrada.current) entrada.current.value = ''
    if (!a) return
    setErro(null)
    setRes(null)
    if (a.size > MAX_BYTES) {
      setErro('Passa de 4 MB. Exporte em CSV (fica bem menor).')
      return
    }
    setLendo(true)
    try {
      const r = await fetch('/api/bm2/clientes/telefones', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: a })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) setErro(j.error || 'Não deu para ler este arquivo.')
      else {
        setRes(j as Resultado)
        router.refresh()
      }
    } catch {
      setErro('A internet caiu no meio do envio. Tente de novo.')
    }
    setLendo(false)
  }

  return (
    <div className="space-y-3">
      <input ref={entrada} type="file" accept={ACEITA} className="sr-only" onChange={(e) => void enviar(e.target.files)} />
      <button type="button" disabled={lendo} onClick={() => entrada.current?.click()} className={`${principal ? 'b2-botao' : 'b2-botao-2'} w-full`}>
        <Icone nome="arquivo" tamanho={18} />
        {lendo ? 'Lendo a lista…' : principal ? 'Subir a lista de clientes' : 'Atualizar a lista de clientes'}
      </button>
      {res && (
        <p className="flex items-start gap-2 text-[13px] text-b2-bom-texto">
          <Icone nome="ok" tamanho={16} className="mt-0.5 shrink-0" />
          <span>
            {res.contatos} telefones lidos: {res.novos} novos e {res.atualizados} atualizados.
            {res.semTelefone > 0 && ` ${res.semTelefone} clientes vieram sem telefone.`}
            {res.repetidos > 0 && ` ${res.repetidos} telefones repetidos ficaram uma vez só.`}
          </span>
        </p>
      )}
      {erro && <p className="text-[13px] text-b2-alerta-texto">{erro}</p>}
    </div>
  )
}
