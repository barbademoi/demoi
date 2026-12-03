'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Erro, useAcao } from '@/components/tarefix/ui'
import type { Clube } from '@/lib/tarefix/planoVendasRegras'
import type { ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { EditorClube, clubeDoLocal, clubeLocalDe, resumoClube, salvarClubeLocal } from '../../plano-vendas/Roteiro'

/** Clube de assinatura da barbearia: se tem, o desconto do assinante e o que já vem incluso. */
export function ClubeCatalogo({ clube, catalogo }: { clube: Clube | null; catalogo: ItemCatalogo[] }) {
  const router = useRouter()
  const [valor, setValor] = useState(() => clubeLocalDe(clube, catalogo))
  const [editando, setEditando] = useState(false)
  const acao = useAcao()
  const servicos = catalogo.filter((c) => c.natureza === 'servico' && c.ativo).map((c) => ({ id: c.id, nome: c.nome }))
  const nomes = catalogo.filter((c) => valor.inclusos.includes(c.id)).map((c) => c.nome)
  return (
    <section className="tf-cartao mb-5 space-y-3 p-4">
      {editando ? (
        <>
          <EditorClube valor={valor} aoMudar={setValor} servicos={servicos} />
          <Erro texto={acao.erro} />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="tf-botao2"
              disabled={acao.pendente}
              onClick={() => {
                setValor(clubeLocalDe(clube, catalogo))
                setEditando(false)
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="tf-botao"
              disabled={acao.pendente || valor.tem === null}
              onClick={() =>
                acao.rodar(
                  () => salvarClubeLocal(valor),
                  () => {
                    setEditando(false)
                    router.refresh()
                  },
                )
              }
            >
              {acao.pendente ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <p className="text-sm">💳 {resumoClube(clubeDoLocal(valor), nomes)}</p>
          <button type="button" className="shrink-0 text-sm font-bold text-tf-marca-texto underline" onClick={() => setEditando(true)}>
            {clube === null ? 'Responder' : 'Mudar'}
          </button>
        </div>
      )}
    </section>
  )
}
