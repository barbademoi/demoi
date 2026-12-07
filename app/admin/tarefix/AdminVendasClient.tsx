'use client'

import { useState, useTransition } from 'react'
import type { Venda } from '@/lib/tarefixModulo/vendas'
import { liberarVendaTarefix, listarVendasTarefix, recusarVendaTarefix } from './actions'

const quando = (v: string | null) =>
  v ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(v)) : '—'
const zap = (n: string) => (n.length <= 11 ? `55${n}` : n)
const valor = (v: Venda) => ((v.valor_centavos ?? 4700) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const NOME: Record<Venda['produto'], string> = { tarefix: 'Tarefix', extrafix: 'Extrafix', barbermeta: 'BarberMeta', plus: 'Plus', unidade: 'Unidade extra', combo: 'Combo', 'unidade-bm': 'Unidade do BarberMeta' }
const APP: Record<string, string> = { tarefix: 'Tarefix', extrafix: 'Extrafix', barbermeta: 'BarberMeta', brindoleta: 'Brindoleta' }
const appsDoCombo = (v: Venda) => (v.detalhes?.itens ?? []).map((i) => APP[i] ?? i)
const nomeProduto = (v: Venda) =>
  v.produto === 'unidade-bm'
    ? v.detalhes?.acao === 'renovar' ? 'Renovação de unidade (BarberMeta)' : 'Unidade do BarberMeta'
    : v.produto === 'combo'
    ? appsDoCombo(v).length === 1
      ? `${appsDoCombo(v)[0]} (cliente)`
      : `Combo ${appsDoCombo(v).join(' + ')}`
    : v.produto === 'unidade' && v.detalhes?.tipo === 'renovar'
    ? 'Renovação de unidade'
    : v.produto === 'unidade' && v.detalhes?.tipo === 'app'
      ? 'App extra na unidade'
      : v.produto === 'unidade' && v.detalhes?.oferta
        ? `Oferta ${APP[v.detalhes.oferta] ?? ''} + unidade`
        : (NOME[v.produto] ?? 'Tarefix')
/** o que acontece ao aprovar */
const efeito = (v: Venda) =>
  v.produto === 'unidade-bm'
    ? v.detalhes?.acao === 'renovar'
      ? `a unidade ${v.empresa} ganha mais 1 ano no login de ${v.email}`
      : `a unidade "${v.empresa}" é criada no login de ${v.email} (BarberMeta), válida por 1 ano`
    : v.produto === 'combo'
    ? `${appsDoCombo(v).join(', ')} ${appsDoCombo(v).length === 1 ? 'é liberado' : 'são liberados'} na conta de ${v.email}`
    : v.produto !== 'unidade'
    ? `o ${nomeProduto(v)} de ${v.email} é liberado${v.produto === 'extrafix' || v.produto === 'barbermeta' ? ' por 1 ano' : ''}`
    : v.detalhes?.tipo === 'renovar'
      ? `${v.empresa} ganha mais 1 ano na conta de ${v.email}`
      : v.detalhes?.tipo === 'app'
        ? `a unidade "${v.empresa}" ganha o app novo na conta de ${v.email}`
        : v.detalhes?.oferta
          ? `o ${APP[v.detalhes.oferta] ?? 'app'} é liberado na conta de ${v.email} e a unidade "${v.empresa}" é criada com Tarefix e Extrafix, válida por 1 ano`
          : `a unidade "${v.empresa}" é criada na conta de ${v.email}, válida por 1 ano`
const COR: Record<Venda['produto'], string> = {
  tarefix: 'border-violet-400/30 bg-violet-400/10 text-violet-200',
  extrafix: 'border-[#39FF14]/40 bg-[#39FF14]/10 text-[#39FF14]',
  barbermeta: 'border-[#F4B942]/40 bg-[#F4B942]/10 text-[#F4B942]',
  plus: 'border-[#D4A85A]/40 bg-[#D4A85A]/10 text-[#D4A85A]',
  unidade: 'border-sky-400/30 bg-sky-400/10 text-sky-200',
  combo: 'border-pink-400/30 bg-pink-400/10 text-pink-200',
  'unidade-bm': 'border-amber-300/40 bg-amber-300/10 text-amber-200',
}
/** checkout da InfinitePay aberto e não pago: a pessoa desistiu (ou ainda vai pagar) */
const checkoutAberto = (v: Venda) => v.status === 'pendente' && v.forma_pagamento === 'checkout' && !v.pago_em
const formaPaga = (v: Venda) => (v.pago_metodo === 'pix' ? 'Pix' : v.pago_metodo ? `Cartão${v.pago_parcelas && v.pago_parcelas > 1 ? ` ${v.pago_parcelas}x` : ''}` : '')

const ROTULO: Record<Venda['status'], [string, string]> = {
  pendente: ['Aguardando conferência', 'border-amber-400/30 bg-amber-400/10 text-amber-200'],
  liberada: ['Acesso liberado', 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'],
  recusada: ['Pagamento não localizado', 'border-red-400/30 bg-red-400/10 text-red-200'],
  reembolsada: ['Reembolsada', 'border-zinc-400/30 bg-zinc-400/10 text-zinc-300'],
}

export default function AdminVendasClient({ inicial }: { inicial: Venda[] }) {
  const [vendas, setVendas] = useState(inicial)
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [liberada, setLiberada] = useState<{ nome: string; mensagem: string; whatsapp: string } | null>(null)
  const [, start] = useTransition()

  const recarregar = async () => setVendas((await listarVendasTarefix()).vendas)

  function liberar(v: Venda) {
    const pergunta = v.pago_em ? `O pagamento de ${valor(v)} (${nomeProduto(v)}) de ${v.nome} já foi conferido na InfinitePay.` : `O Pix de ${valor(v)} (${nomeProduto(v)}) de ${v.nome} foi recebido e conferido?`
    if (!window.confirm(`${pergunta}\n\nAo confirmar, ${efeito(v)}.`)) return
    setErro(null)
    setOcupado(v.id)
    start(async () => {
      const r = await liberarVendaTarefix(v.id)
      setOcupado(null)
      if (!r.ok) return setErro(r.error)
      setLiberada({ nome: v.nome, mensagem: r.mensagem, whatsapp: r.whatsapp })
      await recarregar()
    })
  }

  function recusar(v: Venda) {
    const motivo = (checkoutAberto(v) ? 'checkout não pago' : window.prompt('Por que o pagamento não foi localizado?')?.trim()) ?? ''
    if (!motivo) return
    setOcupado(v.id)
    start(async () => {
      const r = await recusarVendaTarefix(v.id, motivo)
      setOcupado(null)
      if (r.error) return setErro(r.error)
      await recarregar()
    })
  }

  const pendentes = vendas.filter((v) => v.status === 'pendente' && !checkoutAberto(v)).length
  return (
    <section id="vendas" className="mt-12 scroll-mt-6">
      <h2 className="font-serif text-2xl text-text">Vendas pelo site</h2>
      <p className="mt-1 text-sm text-text-muted">
        Checkout próprio (InfinitePay): <span className="font-semibold text-text">/comprar</span> (BarberMeta), <span className="font-semibold text-text">/tarefix/comprar</span>, <span className="font-semibold text-text">/comprar/plus</span> e <span className="font-semibold text-text">/extrafix</span>. Pagou, libera sozinho; aqui ficam os que precisam de você · {pendentes === 0 ? 'nada aguardando' : `${pendentes} aguardando conferência`}
      </p>
      {erro && <p className="mt-4 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">{erro}</p>}

      {liberada && (
        <div className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-5">
          <p className="font-semibold text-emerald-100">✓ Acesso de {liberada.nome} criado. Mande agora (a senha não aparece de novo):</p>
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-black/30 p-4 text-sm text-text">{liberada.mensagem}</pre>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <a href={`https://wa.me/${zap(liberada.whatsapp)}?text=${encodeURIComponent(liberada.mensagem)}`} target="_blank" rel="noopener noreferrer" className="btn-primary text-center">
              Enviar no WhatsApp
            </a>
            <button type="button" className="btn-ghost border border-border" onClick={() => navigator.clipboard.writeText(liberada.mensagem).catch(() => {})}>
              Copiar mensagem
            </button>
            <button type="button" className="btn-ghost" onClick={() => setLiberada(null)}>
              Fechar
            </button>
          </div>
        </div>
      )}

      {vendas.length === 0 ? (
        <div className="card mt-4 p-8 text-center text-sm text-text-muted">Os pedidos aparecem aqui quando alguém tocar em “Já fiz o Pix” na página de vendas.</div>
      ) : (
        <div className="mt-4 space-y-4">
          {vendas.map((v) => (
            <article key={v.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-text">
                    {v.empresa}
                    <span className={`ml-2 rounded-full border px-2 py-0.5 align-middle text-xs font-bold ${COR[v.produto] ?? COR.tarefix}`}>{nomeProduto(v)}</span>
                  </h3>
                  <p className="text-sm text-text-muted">
                    {v.nome} · {v.email}
                  </p>
                  <a href={`https://wa.me/${zap(v.whatsapp)}`} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-primary underline">
                    WhatsApp: {v.whatsapp}
                  </a>
                </div>
                <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${(ROTULO[v.status] ?? ROTULO.pendente)[1]}`}>
                  {checkoutAberto(v) ? 'Checkout aberto (não pagou)' : v.status === 'pendente' && v.pago_em ? `Pago (${formaPaga(v)}): aprove` : v.status === 'liberada' && v.liberada_auto ? `Liberado sozinho${formaPaga(v) ? ` · ${formaPaga(v)}` : ''}` : (ROTULO[v.status] ?? ROTULO.pendente)[0]}
                </span>
              </div>
              <dl className="mt-4 grid gap-3 rounded-xl bg-surface-2 p-4 text-sm sm:grid-cols-3">
                <div><dt className="text-xs uppercase tracking-wide text-text-muted">Valor</dt><dd className="mt-1 font-semibold text-text">{valor(v)}{v.produto === 'extrafix' || v.produto === 'barbermeta' ? ' /ano' : ''}</dd></div>
                <div><dt className="text-xs uppercase tracking-wide text-text-muted">Nome no Pix</dt><dd className="mt-1 font-semibold text-text">{v.payer_name || v.nome}</dd></div>
                <div><dt className="text-xs uppercase tracking-wide text-text-muted">Avisou em</dt><dd className="mt-1 text-text">{quando(v.criado_em)}</dd></div>
              </dl>
              {v.motivo && <p className="mt-3 text-sm text-red-200">Motivo: {v.motivo}</p>}
              {v.status === 'liberada' && v.email_acesso_erro && !v.email_acesso_em && <p className="mt-3 text-sm text-amber-200">O e-mail com o acesso falhou ({v.email_acesso_erro}). Mande o acesso no WhatsApp.</p>}
              {checkoutAberto(v) && (
                <div className="mt-4">
                  <button type="button" disabled={ocupado === v.id} onClick={() => recusar(v)} className="btn-ghost border border-border text-sm">
                    Descartar (não pagou)
                  </button>
                </div>
              )}
              {v.status === 'pendente' && !checkoutAberto(v) && (
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <button type="button" disabled={ocupado === v.id} onClick={() => liberar(v)} className="btn-primary">
                    {ocupado === v.id ? 'Liberando…' : v.pago_em ? 'Liberar agora' : 'Confirmar Pix e liberar'}
                  </button>
                  <button type="button" disabled={ocupado === v.id} onClick={() => recusar(v)} className="btn-ghost border border-red-400/30 text-red-200">
                    Não localizei o pagamento
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
