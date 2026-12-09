'use client'

import { useState, useTransition } from 'react'
import { salvarApoioSonho } from '../../acoes3'

/** Recado curto do dono que aparece no sonho do barbeiro. */
export default function ApoioSonho({ barbeiroId, inicial, nome }: { barbeiroId: string; inicial: string | null; nome: string }) {
  const [texto, setTexto] = useState(inicial ?? '')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [pend, start] = useTransition()
  return (
    <form
      className="mt-3"
      onSubmit={(e) => {
        e.preventDefault()
        setMsg(null)
        start(async () => {
          const r = await salvarApoioSonho(barbeiroId, texto)
          setMsg(r.ok ? { ok: true, t: r.msg ?? 'Salvo.' } : { ok: false, t: r.erro })
        })
      }}
    >
      <label className="text-[13px] font-semibold" htmlFor="apoio">Um recado seu para o {nome}</label>
      <textarea
        id="apoio"
        value={texto}
        maxLength={200}
        rows={3}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Ex.: Tô contigo! Se bater o Ouro, a gente fecha um bônus extra."
        className="b2-campo mt-1 w-full resize-none"
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[12px] text-b2-fraco">{texto.length}/200 · ele vê no sonho dele</span>
        <button type="submit" disabled={pend} className="b2-botao-2 min-h-[44px]">{pend ? 'Salvando…' : 'Salvar recado'}</button>
      </div>
      {msg && <p role="status" className={`mt-2 text-[13px] ${msg.ok ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{msg.t}</p>}
    </form>
  )
}
