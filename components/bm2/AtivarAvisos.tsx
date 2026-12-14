'use client'

import { useEffect, useRef, useState } from 'react'
import Icone from './Icone'
import { ativar, estadoAtual, ehIOS, pedirPermissaoNaHora, type EstadoPush } from '@/lib/push/navegador'
import { chavePublicaAvisos, ligarAvisosDono, ligarAvisosBarbeiro, avisosLigadosAqui, registrarFalhaAvisos } from '@/lib/bm2/inscricaoAvisos'

type Estado = EstadoPush | 'carregando' | 'ligando'

/**
 * Ligar os avisos do 2.0 neste celular. O dono recebe o alerta de ritmo e a
 * retrospectiva; o barbeiro, a faixa batida, o ritmo da manhã e a
 * retrospectiva dele.
 */
export default function AtivarAvisos({ alvo, codigo, itens }: { alvo: 'dono' | 'barbeiro'; codigo?: string; itens: string[] }) {
  const [estado, setEstado] = useState<Estado>('carregando')
  const [erro, setErro] = useState<string | null>(null)
  // A chave vem antes do toque: buscar no servidor DEPOIS do toque faz o
  // iPhone esquecer o gesto e negar o pedido de permissão sem mostrar nada.
  const chave = useRef<string | null>(null)

  useEffect(() => {
    chavePublicaAvisos().then((c) => { if ('chave' in c) chave.current = c.chave }).catch(() => {})
  }, [])

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const e = await estadoAtual()
      if (e === 'ativo') {
        // Ativo no navegador; confere se é inscrição do 2.0.
        try {
          const reg = await navigator.serviceWorker.getRegistration()
          const ins = await reg?.pushManager.getSubscription()
          const ok = ins ? await avisosLigadosAqui(ins.endpoint) : false
          if (vivo) setEstado(ok ? 'ativo' : 'pode-ativar')
        } catch {
          if (vivo) setEstado('pode-ativar')
        }
        return
      }
      if (vivo) setEstado(e)
    })()
    return () => { vivo = false }
  }, [])

  function falhou(msg: string | null, novo: Estado, etapa: string) {
    setErro(msg)
    setEstado(novo)
    registrarFalhaAvisos({ alvo, etapa, erro: msg ?? novo, navegador: navigator.userAgent }).catch(() => {})
  }

  async function ligar() {
    setErro(null)
    setEstado('ligando')
    // Primeiro o pedido de permissão, ainda dentro do toque.
    const permissao = await pedirPermissaoNaHora()
    if (permissao === 'denied') { falhou(null, 'bloqueado', 'permissao'); return }
    if (permissao === 'default') { falhou('O celular não confirmou a permissão. Toque de novo e escolha Permitir.', 'pode-ativar', 'permissao'); return }
    let publica = chave.current
    if (!publica) {
      const c = await chavePublicaAvisos()
      if ('error' in c) { falhou(c.error, 'pode-ativar', 'chave'); return }
      publica = c.chave
    }
    const r = await ativar(publica)
    if (!r.ok) { falhou(r.erro ?? null, r.estado, 'inscricao'); return }
    const g = alvo === 'dono' ? await ligarAvisosDono(r.inscricao) : await ligarAvisosBarbeiro(codigo ?? '', r.inscricao)
    if ('error' in g) { falhou(g.error, 'pode-ativar', 'servidor'); return }
    setEstado('ativo')
  }

  return (
    <section className="b2-cartao p-4" aria-labelledby="t-avisos">
      <div className="mb-1 flex items-center gap-2">
        <Icone nome="sino" tamanho={20} className="text-b2-ouro-texto" />
        <h2 id="t-avisos" className="flex-1 font-semibold">Avisos no celular</h2>
        {estado === 'ativo' && <span className="rounded-full bg-b2-bom/15 px-2 py-0.5 text-[12px] font-semibold text-b2-bom-texto">Ligados</span>}
      </div>
      <ul className="mb-3 space-y-1 text-[13px] text-b2-suave">
        {itens.map((t) => <li key={t} className="flex gap-2"><span className="text-b2-ouro-texto" aria-hidden>•</span>{t}</li>)}
      </ul>

      {estado === 'carregando' && <p className="text-[13px] text-b2-fraco">Conferindo este aparelho…</p>}
      {(estado === 'pode-ativar' || estado === 'ligando') && (
        <button type="button" className="b2-botao w-full" onClick={ligar} disabled={estado === 'ligando'}>
          <Icone nome="sino" tamanho={18} />{estado === 'ligando' ? 'Ligando…' : 'Ligar os avisos'}
        </button>
      )}
      {estado === 'ativo' && <p className="text-[13px] text-b2-suave">Este celular vai receber os avisos do 2.0.</p>}
      {estado === 'precisa-instalar' && (
        <div className="rounded-xl bg-b2-sup2 p-3 text-[13px] leading-snug">
          <p className="font-semibold">No iPhone, primeiro coloque na tela de início:</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-b2-suave">
            <li>Toque em <strong className="text-b2-texto">Compartilhar</strong> (o quadrado com a seta) no Safari.</li>
            <li>Escolha <strong className="text-b2-texto">Adicionar à Tela de Início</strong>.</li>
            <li>Abra pelo ícone novo e toque em Ligar os avisos.</li>
          </ol>
        </div>
      )}
      {estado === 'bloqueado' && (
        <p className="rounded-xl bg-b2-sup2 p-3 text-[13px] text-b2-suave">
          Os avisos estão bloqueados neste navegador. Libere em {ehIOS() ? 'Ajustes → Notificações' : 'Configurações do site → Notificações'} e volte aqui.
        </p>
      )}
      {estado === 'sem-suporte' && <p className="text-[13px] text-b2-suave">Este navegador não recebe avisos. No Android, use o Chrome; no iPhone, o Safari.</p>}
      {erro && <p role="alert" className="mt-2 text-[13px] text-b2-alerta-texto">{erro}</p>}
    </section>
  )
}
