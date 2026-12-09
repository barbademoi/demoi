'use client'

import { useState, useTransition } from 'react'
import { ROSTOS_TERMOMETRO } from '@/lib/bm2/fase3Regras'
import { responderTermometro } from '@/app/b2/[codigo]/acoes3'

/** "Como foi sua semana na barbearia?" — uma vez por semana, anônimo para o dono. */
export default function TermometroPergunta({ codigo }: { codigo: string }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [escolhida, setEscolhida] = useState<number | null>(null)
  const [pendente, iniciar] = useTransition()

  function responder(nota: number) {
    setErro(null)
    setEscolhida(nota)
    iniciar(async () => {
      const r = await responderTermometro(codigo, nota)
      if (r.ok) setMsg(r.msg ?? 'Valeu!')
      else { setErro(r.erro); setEscolhida(null) }
    })
  }

  return (
    <section className="b2-cartao p-4" aria-labelledby="t-termo">
      <h2 id="t-termo" className="text-[15px] font-bold">Como foi sua semana na barbearia?</h2>
      {msg ? (
        <p className="mt-2 text-[14px] text-b2-bom-texto" role="status">{msg}</p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {ROSTOS_TERMOMETRO.map((r) => (
              <button
                key={r.nota}
                type="button"
                disabled={pendente}
                onClick={() => responder(r.nota)}
                aria-label={r.rotulo}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] text-b2-suave transition ${escolhida === r.nota ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'} disabled:opacity-60`}
              >
                <span className="text-[26px] leading-none" aria-hidden>{r.emoji}</span>
                {r.rotulo}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-b2-fraco">O dono só vê a média da equipe, nunca a sua resposta.</p>
          {erro && <p role="alert" className="mt-1 text-[13px] text-b2-alerta-texto">{erro}</p>}
        </>
      )}
    </section>
  )
}
