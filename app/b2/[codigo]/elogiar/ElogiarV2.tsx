'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import { primeiroNome } from '@/lib/bm2/formato'
import { MOTIVOS_ELOGIO } from '@/lib/bm2/fase3Regras'
import { enviarElogio } from '../acoes3'

export default function ElogiarV2({ codigo, colegas, restantes }: { codigo: string; colegas: { id: string; nome: string; foto: string | null }[]; restantes: number }) {
  const router = useRouter()
  const [para, setPara] = useState<string | null>(null)
  const [motivo, setMotivo] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [pendente, iniciar] = useTransition()

  if (restantes <= 0 && !msg) {
    return <p className="b2-cartao p-4 text-[14px] text-b2-suave">Você já mandou os elogios desta semana. Na segunda libera de novo.</p>
  }

  function enviar() {
    if (!para || !motivo) return
    setMsg(null)
    iniciar(async () => {
      const r = await enviarElogio(codigo, para, motivo, texto)
      if (r.ok) {
        setMsg({ ok: true, t: r.msg ?? 'Elogio enviado.' })
        setPara(null); setMotivo(null); setTexto('')
        router.refresh()
      } else setMsg({ ok: false, t: r.erro })
    })
  }

  return (
    <>
      {msg && <p role="status" className={`b2-cartao p-4 text-[14px] ${msg.ok ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{msg.t}</p>}
      <section className="b2-cartao p-4" aria-labelledby="t-quem">
        <h2 id="t-quem" className="mb-3 text-[15px] font-bold">Para quem?</h2>
        <div className="grid grid-cols-3 gap-2">
          {colegas.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={para === c.id}
              onClick={() => setPara(c.id)}
              className={`flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-xl border p-2 text-[13px] ${para === c.id ? 'border-b2-ouro bg-b2-ouro/10 font-semibold' : 'border-b2-borda bg-b2-sup2'}`}
            >
              <Avatar nome={c.nome} foto={c.foto} tamanho={40} />
              <span className="w-full truncate">{primeiroNome(c.nome)}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="b2-cartao p-4" aria-labelledby="t-porque">
        <h2 id="t-porque" className="mb-3 text-[15px] font-bold">Por quê?</h2>
        <div className="flex flex-wrap gap-2">
          {MOTIVOS_ELOGIO.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={motivo === m}
              onClick={() => setMotivo(m)}
              className={`min-h-[40px] rounded-full border px-3 text-[13px] ${motivo === m ? 'border-b2-ouro bg-b2-ouro/10 font-semibold' : 'border-b2-borda text-b2-suave'}`}
            >
              {m}
            </button>
          ))}
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-[12px] font-semibold text-b2-suave">Quer escrever algo? (opcional)</span>
          <textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 140))} rows={2} className="b2-campo resize-none text-[14px]" placeholder="Valeu por segurar o cliente das 18h!" />
        </label>
      </section>
      <button type="button" className="b2-botao w-full" disabled={!para || !motivo || pendente} onClick={enviar}>
        <Icone nome="enviar" tamanho={18} />{pendente ? 'Enviando…' : 'Mandar elogio'}
      </button>
      <p className="text-center text-[12px] text-b2-fraco">Faltam {restantes} {restantes === 1 ? 'elogio' : 'elogios'} esta semana.</p>
    </>
  )
}
