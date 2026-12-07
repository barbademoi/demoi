'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import type { Link } from '@/lib/centralVendas/links'
import { arquivarLinkAcao } from './acoes'
import { FormLink } from './FormLink'

/** Editar e arquivar (ou trazer de volta) um link. */
export default function AcoesLink({ link }: { link: Link }) {
  const [editando, setEditando] = useState(false)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const router = useRouter()

  function arquivar() {
    if (link.ativo && !confirm(`Arquivar "${link.nome}"? Ele sai da lista, mas continua levando ao destino e contando os cliques.`)) return
    setErro(null)
    iniciar(async () => {
      const r = await arquivarLinkAcao(link.id, !link.ativo)
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => setEditando(true)} className="rounded-lg px-2 py-1 text-xs font-semibold text-fire-suave hover:bg-fire-painel2 hover:text-fire-texto">
        Editar
      </button>
      <button type="button" onClick={arquivar} disabled={pendente} className="rounded-lg px-2 py-1 text-xs font-semibold text-fire-suave hover:bg-fire-painel2 hover:text-fire-texto disabled:opacity-50">
        {pendente ? '…' : link.ativo ? 'Arquivar' : 'Reativar'}
      </button>
      {erro && <span className="text-xs text-fire-vermelho">{erro}</span>}
      {editando && <FormLink link={link} onFechar={() => setEditando(false)} />}
    </div>
  )
}
