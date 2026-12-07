'use client'

/**
 * Liga os avisos de venda NESTE aparelho. No Android e no computador a
 * inscrição do BarberMeta já vale para o Demôi Fire (mesmo site); no iPhone,
 * cada app da tela de início tem a dele, então o botão aparece aqui também.
 */

import { useEffect, useState } from 'react'
import { ativar, estadoAtual, type EstadoPush } from '@/lib/push/navegador'
import { chavePublicaPush, inscreverDono } from '@/app/notificacoes/actions'

export default function AvisosNoCelular() {
  const [estado, setEstado] = useState<EstadoPush | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    estadoAtual().then(setEstado).catch(() => setEstado('sem-suporte'))
  }, [])

  if (!estado || estado === 'sem-suporte') return null

  const ligar = async () => {
    setOcupado(true)
    setMsg(null)
    try {
      const c = await chavePublicaPush()
      if ('error' in c) { setMsg(c.error); return }
      const r = await ativar(c.chave)
      if (!r.ok) { setEstado(r.estado); if (r.erro) setMsg(r.erro); return }
      const s = await inscreverDono(r.inscricao)
      if (s.error) { setMsg(s.error); return }
      setEstado('ativo')
    } finally {
      setOcupado(false)
    }
  }

  if (estado === 'ativo') {
    return (
      <span className="hidden items-center gap-1.5 rounded-full border border-fire-borda px-2.5 py-1 text-xs font-semibold text-fire-suave sm:inline-flex" title="Você recebe cada venda e o fechamento das 8h neste aparelho">
        <span className="h-1.5 w-1.5 rounded-full bg-fire-verde" /> Avisos ligados
      </span>
    )
  }

  return (
    <div className="relative">
      <button
        type="button"
        disabled={ocupado || estado === 'bloqueado'}
        title={estado === 'bloqueado' ? 'Avisos bloqueados neste navegador: libere nas configurações do site' : undefined}
        onClick={() => (estado === 'precisa-instalar' ? setMsg('No Safari: Compartilhar → Adicionar à Tela de Início. Depois abra o Demôi Fire por lá e toque aqui de novo.') : ligar())}
        className="inline-flex items-center gap-1.5 rounded-full border border-fire-marca/50 bg-fire-marca/10 px-2.5 py-1 text-xs font-semibold text-fire-texto transition hover:bg-fire-marca/20 disabled:opacity-60"
      >
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        <span className={estado === 'bloqueado' ? 'hidden sm:inline' : ''}>{estado === 'bloqueado' ? 'Avisos bloqueados' : ocupado ? 'Ligando…' : 'Ligar avisos'}</span>
      </button>
      {msg && (
        <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-fire-borda bg-fire-painel2 p-3 text-xs leading-relaxed text-fire-suave shadow-xl">
          {msg}
          <button type="button" onClick={() => setMsg(null)} className="mt-2 block font-semibold text-fire-texto">Entendi</button>
        </div>
      )}
    </div>
  )
}
