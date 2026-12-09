'use client'

import { useState } from 'react'
import Icone from './Icone'

/** Copia um texto (ex.: o link do barbeiro) e mostra "Copiado". */
export default function BotaoCopiar({ texto, rotulo = 'Copiar link', className = '' }: { texto: string; rotulo?: string; className?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className={`b2-botao-2 ${className}`}
      onClick={() => {
        const feito = () => { setOk(true); setTimeout(() => setOk(false), 1600) }
        if (navigator.clipboard) navigator.clipboard.writeText(texto).then(feito).catch(() => prompt('Copie:', texto))
        else prompt('Copie:', texto)
      }}
    >
      <Icone nome={ok ? 'ok' : 'copiar'} tamanho={16} />
      {ok ? 'Copiado' : rotulo}
    </button>
  )
}
