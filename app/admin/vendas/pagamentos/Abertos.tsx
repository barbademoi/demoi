'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { mensagemRecuperacao, type Aberto } from '@/lib/centralVendas/pagamentos'
import { linkWhats } from '@/lib/centralVendas/pessoas'
import { reaisCurto } from '@/lib/centralVendas/regras'
import { descartarAbertoAcao } from './acoes'

const quando = (dias: number) => (dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`)

/** Abriu o checkout e não pagou: mandar o link de novo no WhatsApp, ou descartar. */
export default function Abertos({ lista }: { lista: Aberto[] }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const router = useRouter()

  function descartar(a: Aberto) {
    if (!confirm(`Descartar o pedido de ${a.nome} (${a.produto})?\n\nUse quando a pessoa desistiu: o pedido sai desta lista.`)) return
    setErro(null)
    iniciar(async () => {
      const r = await descartarAbertoAcao(a.id)
      if (!r.ok) setErro(r.erro)
      else router.refresh()
    })
  }

  if (!lista.length) return <p className="fire-painel p-5 text-sm text-fire-suave">Ninguém com pedido aberto nos últimos 30 dias.</p>
  return (
    <>
      <ul className="space-y-2">
        {lista.map((a) => (
          <li key={a.id} className="fire-painel flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-fire-texto">
                {a.nome}
                {a.empresa && a.empresa !== a.nome && <span className="font-normal text-fire-suave"> · {a.empresa}</span>}
              </p>
              <p className="truncate text-xs text-fire-suave">
                {a.produto} · {reaisCurto(a.valorCentavos)} · {quando(a.dias)}
                {a.email ? ` · ${a.email}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {a.whatsapp ? (
                <a
                  href={linkWhats(a.whatsapp, mensagemRecuperacao(a))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-fire-marca/50 bg-fire-marca/15 px-3 py-1.5 text-xs font-semibold text-fire-texto transition hover:bg-fire-marca/25"
                >
                  Recuperar no WhatsApp
                </a>
              ) : (
                <span className="text-xs text-fire-suave">sem WhatsApp</span>
              )}
              <button type="button" disabled={pendente} onClick={() => descartar(a)} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-fire-suave transition hover:bg-fire-painel2 hover:text-fire-texto disabled:opacity-50">
                Descartar
              </button>
            </div>
          </li>
        ))}
      </ul>
      {erro && <p className="mt-2 text-xs text-fire-vermelho">{erro}</p>}
    </>
  )
}
