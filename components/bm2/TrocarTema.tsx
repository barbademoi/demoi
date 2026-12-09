'use client'

import { useEffect, useState } from 'react'
import { CHAVE_TEMA_B2 } from './ScriptTema'
import Icone from './Icone'

/** Escuro (padrão) ou claro. Fica salvo neste aparelho. */
export default function TrocarTema() {
  const [claro, setClaro] = useState(false)
  useEffect(() => {
    setClaro(document.documentElement.getAttribute('data-b2-tema') === 'claro')
  }, [])
  function escolher(c: boolean) {
    setClaro(c)
    try {
      if (c) {
        localStorage.setItem(CHAVE_TEMA_B2, 'claro')
        document.documentElement.setAttribute('data-b2-tema', 'claro')
      } else {
        localStorage.removeItem(CHAVE_TEMA_B2)
        document.documentElement.removeAttribute('data-b2-tema')
      }
    } catch {
      if (c) document.documentElement.setAttribute('data-b2-tema', 'claro')
      else document.documentElement.removeAttribute('data-b2-tema')
    }
  }
  return (
    <div role="radiogroup" aria-label="Aparência" className="grid grid-cols-2 gap-1 rounded-2xl bg-b2-sup2 p-1">
      {[{ c: false, rotulo: 'Escuro', icone: 'lua' as const }, { c: true, rotulo: 'Claro', icone: 'sol' as const }].map((o) => (
        <button
          key={o.rotulo}
          type="button"
          role="radio"
          aria-checked={claro === o.c}
          onClick={() => escolher(o.c)}
          className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-[14px] font-semibold ${claro === o.c ? 'bg-b2-sup text-b2-texto shadow' : 'text-b2-suave'}`}
        >
          <Icone nome={o.icone} tamanho={18} />{o.rotulo}
        </button>
      ))}
    </div>
  )
}
