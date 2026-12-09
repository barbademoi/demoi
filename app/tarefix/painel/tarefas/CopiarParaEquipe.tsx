'use client'

import { useState } from 'react'
import { Erro, useAcao } from '@/components/tarefix/ui'
import { juntarNomes } from '@/lib/tarefix/sugestoesEquipe'
import { copiarParaEquipe } from './acoes'

type Props = {
  tipo: 'modelo' | 'avulsa'
  id: string
  /** Outros da equipe (ativos), sem quem está sendo editado. */
  equipe: { id: string; nome: string }[]
  aoCopiar: (mensagem: string) => void
}

/** Dentro do "Editar tarefa": copia a tarefa salva para outras pessoas da equipe. */
export function CopiarParaEquipe({ tipo, id, equipe, aoCopiar }: Props) {
  const [aberto, setAberto] = useState(false)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const acao = useAcao()
  if (equipe.length === 0) return null

  const todos = marcados.size === equipe.length
  function alternar(cid: string) {
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(cid)) n.delete(cid)
      else n.add(cid)
      return n
    })
  }

  if (!aberto) {
    return (
      <button type="button" className="tf-botao2 w-full" onClick={() => setAberto(true)}>
        Usar também para outros da equipe
      </button>
    )
  }

  return (
    <div className="space-y-3 rounded-2xl border border-tf-borda p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-extrabold">Usar também para</p>
          <p className="text-sm text-tf-suave">Cada um recebe uma cópia da tarefa como está salva. Depois dá para mudar a de cada um.</p>
        </div>
        {equipe.length > 1 && (
          <button
            type="button"
            className="min-h-[36px] shrink-0 text-sm font-bold text-tf-marca-texto"
            onClick={() => setMarcados(todos ? new Set() : new Set(equipe.map((c) => c.id)))}
          >
            {todos ? 'Desmarcar' : 'Todos'}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {equipe.map((c) => {
          const sel = marcados.has(c.id)
          return (
            <button
              key={c.id}
              type="button"
              role="checkbox"
              aria-checked={sel}
              onClick={() => alternar(c.id)}
              className={`min-h-[44px] rounded-full border px-4 font-bold transition ${sel ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda text-tf-texto'}`}
            >
              {sel ? '✓ ' : ''}
              {c.nome.split(' ')[0]}
            </button>
          )
        })}
      </div>
      <Erro texto={acao.erro} />
      <div className="flex gap-2">
        <button type="button" className="tf-botao2 flex-1" disabled={acao.pendente} onClick={() => setAberto(false)}>
          Cancelar
        </button>
        <button
          type="button"
          className="tf-botao flex-[2]"
          disabled={marcados.size === 0 || acao.pendente}
          onClick={() =>
            acao.rodar(async () => {
              const r = await copiarParaEquipe(tipo, id, Array.from(marcados))
              if (r.ok) {
                const partes = [
                  r.copiadas.length > 0 && `Copiada para ${juntarNomes(r.copiadas)}`,
                  r.jaTinham.length > 0 && `${juntarNomes(r.jaTinham)} já ${r.jaTinham.length > 1 ? 'tinham' : 'tinha'}`,
                ].filter(Boolean)
                aoCopiar(partes.join('. '))
              }
              return r
            })
          }
        >
          {acao.pendente ? 'Copiando…' : marcados.size === 0 ? 'Escolha quem' : `Copiar para ${marcados.size}`}
        </button>
      </div>
    </div>
  )
}
