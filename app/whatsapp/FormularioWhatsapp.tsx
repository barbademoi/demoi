'use client'

/**
 * O formulário do WhatsApp obrigatório.
 *
 * ── POR QUE A TELA EXPLICA O MOTIVO ─────────────────────────────────────────
 * Pedir telefone sem dizer pra quê, numa tela que bloqueia, parece coleta de
 * dado — e quem pagou pelo sistema tem todo direito de se irritar. As três
 * razões listadas são as de verdade: suporte, aviso de conta e comunidade.
 * Dizer o motivo é o que transforma uma catraca num pedido razoável.
 *
 * ── NÃO TEM "PULAR", MAS TEM SAÍDA ──────────────────────────────────────────
 * O campo é obrigatório, então não existe botão de pular. Existe "sair da
 * conta": uma tela sem nenhuma saída é uma armadilha, e armadilha gera
 * mensagem no seu WhatsApp, não cadastro.
 */

import { useState, useTransition } from 'react'
import { mascarar, normalizarWhatsapp } from '@/lib/whatsapp'
import { salvarWhatsapp } from './actions'
import { logout } from '@/app/login/actions'

const LATAO = '#E2C68C'
const LATAO_CLARO = '#F4D998'
const VERDE = '#3FE28F'

const MOTIVOS = [
  'Suporte pelo WhatsApp quando você precisar de ajuda',
  'Aviso antes da sua assinatura vencer, pra não perder acesso',
  'Entrada na comunidade com mais de 600 donos de barbearia',
]

export default function FormularioWhatsapp() {
  const [valor, setValor] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, iniciar] = useTransition()

  const checado = normalizarWhatsapp(valor)
  const podeEnviar = checado.ok && !enviando

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    // Mostra o recado da régua só quando a pessoa tenta enviar. Reclamar a
    // cada tecla, com o número ainda pela metade, só atrapalha.
    if (!checado.ok) { setErro(checado.recado); return }
    iniciar(async () => {
      const r = await salvarWhatsapp(checado.numero)
      if (r && 'erro' in r) setErro(r.erro)
    })
  }

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#0A0A0C] px-4 py-10"
      style={{ fontFamily: 'var(--font-inter), system-ui, sans-serif' }}
    >
      <div
        className="w-full max-w-[30rem] overflow-hidden rounded-3xl border bg-[#0F0F13] shadow-[0_24px_70px_rgba(0,0,0,.65)]"
        style={{ borderColor: 'rgba(226,198,140,0.28)' }}
      >
        <div
          aria-hidden
          className="h-1 w-full"
          style={{ background: `linear-gradient(90deg, ${LATAO}, ${LATAO_CLARO}, ${LATAO})` }}
        />

        <div className="px-6 pb-7 pt-7 sm:px-8">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl sm:h-14 sm:w-14"
            style={{ background: 'rgba(63,226,143,0.12)', border: '1px solid rgba(63,226,143,0.3)' }}
            aria-hidden
          >
            <svg viewBox="0 0 24 24" fill="none" stroke={VERDE} strokeWidth="1.9"
              strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6 sm:h-7 sm:w-7">
              <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.9-.9L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z" />
            </svg>
          </div>

          <h1 className="mt-4 text-[28px] font-bold leading-[1.15] text-white sm:text-[30px]">
            Confirme seu WhatsApp
          </h1>
          <p className="mt-3 text-[18px] font-medium leading-[1.45] text-white/80">
            Só falta isso pra continuar. É uma vez só, e serve pra três coisas:
          </p>

          <ul className="mt-4 space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.035] p-3.5">
            {MOTIVOS.map((m) => (
              <li key={m} className="flex items-start gap-3">
                <svg viewBox="0 0 24 24" fill="none" stroke={VERDE} strokeWidth="3"
                  strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-5 w-5 shrink-0" aria-hidden>
                  <path d="m4 12.5 5 5L20 6.5" />
                </svg>
                <span className="text-[17px] font-medium leading-[1.35] text-white/90">{m}</span>
              </li>
            ))}
          </ul>

          <form onSubmit={enviar} className="mt-6" noValidate>
            <label htmlFor="whatsapp" className="block text-[15px] font-semibold text-white/70">
              Seu número, com DDD
            </label>
            <input
              id="whatsapp"
              name="whatsapp"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              autoFocus
              placeholder="(11) 98888-7777"
              value={valor}
              onChange={(e) => { setValor(mascarar(e.target.value)); setErro(null) }}
              aria-invalid={erro ? true : undefined}
              aria-describedby={erro ? 'whatsapp-erro' : undefined}
              className="mt-2 min-h-[56px] w-full rounded-2xl border bg-[#141419] px-4 text-[20px] font-semibold tracking-wide text-white outline-none transition placeholder:text-white/25 focus:border-[#3FE28F]"
              style={{ borderColor: erro ? 'rgba(248,113,113,.65)' : 'rgba(255,255,255,0.14)' }}
            />

            {erro && (
              <p id="whatsapp-erro" role="alert" className="mt-2.5 text-[16px] font-medium text-red-400">
                {erro}
              </p>
            )}

            <button
              type="submit"
              disabled={!podeEnviar}
              className="mt-5 flex min-h-[56px] w-full items-center justify-center rounded-2xl px-5 text-[19px] font-bold text-[#0A0A0C] transition hover:brightness-105 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-40"
              style={{ background: VERDE, boxShadow: '0 12px 30px rgba(63,226,143,0.18)' }}
            >
              {enviando ? 'Salvando…' : 'Salvar e continuar'}
            </button>
          </form>

          <p className="mt-4 text-[14px] leading-snug text-white/40">
            Seu número fica só com a gente. Não vendemos, não repassamos e não
            mandamos propaganda de terceiros.
          </p>

          {/* Saída de verdade: chama a action que encerra a sessão. Um link
              pro /login não serviria — a sessão continuaria viva e o
              middleware traria a pessoa de volta pra cá, em círculo. */}
          <div className="mt-5 border-t border-white/10 pt-4">
            <form action={logout}>
              <button
                type="submit"
                className="min-h-[44px] text-[15px] font-semibold text-white/35 transition hover:text-white/70"
              >
                Sair da conta
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
