'use client'

import { useState, useTransition } from 'react'
import { METAIS, NOMES_METAL, gradienteAmostra, type Metal } from '@/lib/bm2/metal'
import { salvarMetal } from '@/app/v2/acoesMetal'

/**
 * Seletor do metal do visual. Troca na hora (no atributo da casca) e grava
 * para a barbearia: vale também nas telas dos barbeiros e na TV.
 */
export default function EscolherMetal({ atual }: { atual: Metal }) {
  const [metal, setMetal] = useState<Metal>(atual)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [pendente, iniciar] = useTransition()

  function aplicar(m: Metal) {
    document.querySelectorAll('.bm2[data-b2-metal]').forEach((el) => el.setAttribute('data-b2-metal', m))
  }

  function escolher(m: Metal) {
    if (m === metal) return
    const antes = metal
    setMetal(m)
    aplicar(m)
    setAviso(null)
    iniciar(async () => {
      const r = await salvarMetal(m)
      if ('error' in r) {
        setMetal(antes)
        aplicar(antes)
        setAviso({ tipo: 'erro', texto: r.error })
      } else {
        setAviso({ tipo: 'ok', texto: `${NOMES_METAL[m]} salvo. Vale também para os barbeiros e a TV.` })
      }
    })
  }

  return (
    <div>
      <div role="radiogroup" aria-label="Metal do visual" className="grid grid-cols-4 gap-2 sm:grid-cols-8">
        {METAIS.map((m) => {
          const ativo = metal === m
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={ativo}
              onClick={() => escolher(m)}
              className={`flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl px-1 py-2 text-[12px] font-semibold transition ${ativo ? 'bg-b2-sup2 text-b2-texto ring-2 ring-b2-ouro' : 'text-b2-suave ring-1 ring-b2-borda hover:bg-b2-sup2'}`}
            >
              <span
                aria-hidden
                className="h-8 w-8 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_2px_6px_rgba(0,0,0,0.35)]"
                style={{ background: gradienteAmostra(m) }}
              />
              {NOMES_METAL[m]}
            </button>
          )
        })}
      </div>
      <p aria-live="polite" className={`mt-2 min-h-[18px] text-[12px] ${aviso?.tipo === 'erro' ? 'text-b2-alerta-texto' : 'text-b2-suave'}`}>
        {pendente ? 'Salvando…' : aviso?.texto ?? 'Vale para as suas telas, as dos barbeiros e a TV.'}
      </p>
    </div>
  )
}
