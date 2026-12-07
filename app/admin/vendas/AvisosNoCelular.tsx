'use client'

/**
 * Os avisos de venda chegam só no app Demôi Fire (um aviso, um app).
 *
 * Dentro do Fire (ou no navegador do computador/Android) o botão liga os
 * avisos deste aparelho. Dentro de outro app da tela de início (BarberMeta,
 * Tarefix, Extrafix) ele NÃO inscreve: explica como instalar o Fire, senão o
 * mesmo aviso volta a chegar em todos os apps.
 */

import { useEffect, useState } from 'react'
import type { EstadoPush } from '@/lib/push/navegador'
import { ativarFire, desligarFireAqui, endpointDoFire, estadoFire, marcarSeVeioDoAtalho, ondeEstouAgora } from '@/lib/fire/navegador'
import { LINK_INSTALAR_FIRE, type OndeEstou } from '@/lib/fire/app'
import { chaveDoFire, desligarFire, inscreverFire, testarFire } from './acoesAvisos'

function Sino() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  )
}

function CopiarLink() {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(`https://${LINK_INSTALAR_FIRE}`).then(() => { setOk(true); setTimeout(() => setOk(false), 2000) }).catch(() => {})
      }}
      className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-fire-borda bg-fire-painel px-2.5 py-1.5 font-mono text-[11px] text-fire-texto"
    >
      {ok ? 'Copiado ✓' : `${LINK_INSTALAR_FIRE} · copiar`}
    </button>
  )
}

export default function AvisosNoCelular() {
  const [estado, setEstado] = useState<EstadoPush | null>(null)
  const [onde, setOnde] = useState<OndeEstou>('navegador')
  const [ocupado, setOcupado] = useState(false)
  const [aberto, setAberto] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    marcarSeVeioDoAtalho()
    setOnde(ondeEstouAgora())
    estadoFire().then(setEstado).catch(() => setEstado('sem-suporte'))
  }, [])

  if (!estado || estado === 'sem-suporte') return null

  const ligar = async () => {
    setOcupado(true)
    setMsg(null)
    try {
      const c = await chaveDoFire()
      if ('erro' in c) { setMsg(c.erro); setAberto(true); return }
      const r = await ativarFire(c.chave)
      if (!r.ok) {
        setEstado(r.estado)
        if (r.erro) { setMsg(r.erro); setAberto(true) }
        return
      }
      const s = await inscreverFire(r.inscricao)
      if (!s.ok) { setMsg(s.erro); setAberto(true); return }
      setEstado('ativo')
      setMsg(s.entregue ? 'Pronto. Chegou um aviso de teste: as vendas vão chegar assim, só aqui.' : 'Avisos ligados. O teste não chegou agora: confira se o Fire pode mandar notificações nos Ajustes.')
      setAberto(true)
    } finally {
      setOcupado(false)
    }
  }

  const testar = async () => {
    setOcupado(true)
    try {
      const e = await endpointDoFire()
      if (!e) { setEstado('pode-ativar'); setMsg('Este aparelho perdeu a inscrição. Toque em Ligar avisos.'); return }
      const r = await testarFire(e)
      setMsg(r.ok ? (r.entregue ? 'Teste enviado. Deve chegar em segundos.' : 'O teste não chegou: veja se as notificações do Fire estão permitidas.') : r.erro)
    } finally {
      setOcupado(false)
    }
  }

  const desligar = async () => {
    setOcupado(true)
    try {
      const e = await desligarFireAqui()
      if (e) await desligarFire(e)
      setEstado('pode-ativar')
      setMsg('Avisos desligados neste aparelho.')
    } finally {
      setOcupado(false)
    }
  }

  const ativo = estado === 'ativo'
  const precisaInstalar = estado === 'precisa-instalar'

  return (
    <div className="relative">
      {ativo ? (
        <button
          type="button"
          onClick={() => { setMsg(null); setAberto((a) => !a) }}
          className="inline-flex items-center gap-1.5 rounded-full border border-fire-borda px-2.5 py-1 text-xs font-semibold text-fire-suave transition hover:text-fire-texto"
          title="Você recebe cada venda e o fechamento das 8h neste aparelho"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-fire-verde" /> <span className="hidden sm:inline">Avisos ligados</span><span className="sm:hidden">Avisos</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={ocupado || estado === 'bloqueado'}
          title={estado === 'bloqueado' ? 'Avisos bloqueados: libere nas configurações do site' : undefined}
          onClick={() => (precisaInstalar ? (setMsg(null), setAberto((a) => !a)) : ligar())}
          className="inline-flex items-center gap-1.5 rounded-full border border-fire-marca/50 bg-fire-marca/10 px-2.5 py-1 text-xs font-semibold text-fire-texto transition hover:bg-fire-marca/20 disabled:opacity-60"
        >
          <Sino />
          <span className={estado === 'bloqueado' ? 'hidden sm:inline' : ''}>
            {estado === 'bloqueado' ? 'Avisos bloqueados' : ocupado ? 'Ligando…' : precisaInstalar ? 'Avisos no Fire' : 'Ligar avisos'}
          </span>
        </button>
      )}

      {aberto && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-xl border border-fire-borda bg-fire-painel2 p-3 text-xs leading-relaxed text-fire-suave shadow-xl">
          {msg ? (
            <p className="text-fire-texto">{msg}</p>
          ) : precisaInstalar && onde === 'outro-app' ? (
            <>
              <p className="font-semibold text-fire-texto">Aqui é outro app.</p>
              <p className="mt-1">Os avisos de venda chegam só no app Demôi Fire, para não repetir no BarberMeta, no Tarefix e no Extrafix. Abra o Safari e entre em:</p>
              <CopiarLink />
            </>
          ) : precisaInstalar ? (
            <>
              <p className="font-semibold text-fire-texto">Instale o Demôi Fire</p>
              <p className="mt-1">No iPhone os avisos chegam pelo app da tela de início. São 3 toques:</p>
              <a href="/fire" className="mt-2 inline-flex rounded-lg bg-fire-marca px-3 py-1.5 font-semibold text-white">Ver como instalar</a>
            </>
          ) : ativo ? (
            <>
              <p className="text-fire-texto">Cada venda, reembolso, Pix para aprovar e o fechamento das 8h chegam neste aparelho.</p>
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={ocupado} onClick={testar} className="rounded-lg border border-fire-borda px-2.5 py-1.5 font-semibold text-fire-texto disabled:opacity-60">Mandar teste</button>
                <button type="button" disabled={ocupado} onClick={desligar} className="rounded-lg px-2.5 py-1.5 font-semibold text-fire-suave hover:text-fire-texto disabled:opacity-60">Desligar aqui</button>
              </div>
            </>
          ) : null}
          <button type="button" onClick={() => { setAberto(false); setMsg(null) }} className="mt-2 block font-semibold text-fire-texto">Fechar</button>
        </div>
      )}
    </div>
  )
}
