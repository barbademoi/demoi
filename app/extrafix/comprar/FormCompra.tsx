'use client'

import { useState } from 'react'
import { validarCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { registrarCompra } from './acoes'

type Props = {
  valorCentavos: number
  /** Pix copia e cola com o valor (null = sem chave cadastrada) */
  copiaECola: string | null
  qr: string | null
  recebedor: string
  /** reserva quando não há chave: o link de cobrança do Tarefix */
  linkPagamento: string
  agoraParam: string | null
}

const campo = 'w-full min-h-[52px] rounded-xl border border-[#26262a] bg-[#0B0B0C] px-4 text-base text-white placeholder:text-[#6b6b75] focus:border-[#39FF14] focus:outline-none'
const rotulo = 'mb-1.5 block text-sm font-semibold text-[#c4c4cc]'
const passo = 'mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#39FF14]'
const botao = 'flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-[#39FF14] px-6 text-[17px] font-extrabold text-[#0B0B0C] disabled:opacity-60'

const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace('.', ',')}`

/** Formulário → Pix com o valor certo → "Já paguei" (a compra fica pendente). */
export function FormCompra({ valorCentavos, copiaECola, qr, recebedor, linkPagamento, agoraParam }: Props) {
  const [d, setD] = useState({ barbearia: '', dono: '', whatsapp: '', email: '', barbeiros: 3, payer: '', site: '' })
  const [etapa, setEtapa] = useState<'dados' | 'pix' | 'pronto'>('dados')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const set = (k: 'barbearia' | 'dono' | 'whatsapp' | 'email' | 'payer' | 'site') => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value })
  const barbeiros = (n: number) => setD({ ...d, barbeiros: Math.min(20, Math.max(1, n || 1)) })

  async function copiar() {
    if (!copiaECola) return
    try {
      await navigator.clipboard.writeText(copiaECola)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2400)
    } catch {
      setErro('Não consegui copiar. Toque no código, selecione e copie.')
    }
  }

  async function jaPaguei() {
    setErro(null)
    setEnviando(true)
    try {
      const r = await registrarCompra(d, agoraParam, valorCentavos)
      if (r.ok) setEtapa('pronto')
      else setErro(r.erro)
    } catch {
      setErro('Sem conexão. Tente de novo.')
    }
    setEnviando(false)
  }

  if (etapa === 'pronto') {
    return (
      <div className="rounded-3xl border border-[#26262a] bg-[#111113] p-7 text-center">
        <p className="font-[family-name:var(--xf-titulo)] text-4xl font-extrabold text-[#39FF14]">Compra registrada!</p>
        <p className="mt-4 text-[#c4c4cc]">
          Eu confiro o Pix e você recebe no <b className="text-white">WhatsApp</b> o link, o e-mail e a senha para entrar no Extrafix.
        </p>
      </div>
    )
  }

  if (etapa === 'pix') {
    return (
      <div className="space-y-6 rounded-3xl border border-[#26262a] bg-[#111113] p-5 sm:p-7">
        <div>
          <p className={passo}>2. Faça o Pix de {reais(valorCentavos)}</p>
          {copiaECola ? (
            <div className="space-y-4">
              {qr && (
                <div className="mx-auto w-fit rounded-2xl bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt={`QR Code do Pix de ${reais(valorCentavos)}`} className="h-52 w-52" />
                </div>
              )}
              <div>
                <label className={rotulo} htmlFor="x-pix">
                  Pix copia e cola
                </label>
                <textarea id="x-pix" readOnly value={copiaECola} rows={3} className={`${campo} resize-none py-3 font-mono text-xs leading-relaxed`} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" onClick={copiar} className="mt-2 flex min-h-[48px] w-full items-center justify-center rounded-xl border border-[#39FF14] text-base font-bold text-[#39FF14]">
                  {copiado ? 'Copiado ✓ Agora cole no app do banco' : 'Copiar o código do Pix'}
                </button>
                <p className="mt-2 text-sm text-[#9a9aa2]">
                  Confira no banco: {recebedor ? <b className="text-white">{recebedor}</b> : null} · <b className="text-white">{reais(valorCentavos)}</b>
                </p>
              </div>
            </div>
          ) : linkPagamento ? (
            <div className="space-y-2">
              <a href={linkPagamento} target="_blank" rel="noopener noreferrer" className={botao}>
                Pagar {reais(valorCentavos)} com Pix ↗
              </a>
              <p className="text-sm text-[#9a9aa2]">
                Confira o valor no banco: <b className="text-white">{reais(valorCentavos)}</b>
              </p>
            </div>
          ) : (
            <p className="rounded-xl border border-[#26262a] p-4 text-sm text-[#c4c4cc]">O Pix está indisponível agora. Chame no WhatsApp (35) 99824-8211.</p>
          )}
        </div>

        <div>
          <p className={passo}>3. Avise que pagou</p>
          <details className="mb-3">
            <summary className="cursor-pointer text-sm text-[#9a9aa2] underline decoration-dotted">O Pix foi feito em outro nome? Conta aqui</summary>
            <input className={`${campo} mt-2`} maxLength={120} value={d.payer} onChange={set('payer')} placeholder="Nome de quem fez o Pix" />
          </details>
          {erro && (
            <p role="alert" className="mb-3 rounded-xl border border-[#ff6b6b]/40 bg-[#ff6b6b]/10 p-3 text-sm text-[#ffb4b4]">
              {erro}
            </p>
          )}
          <button type="button" onClick={jaPaguei} disabled={enviando} className={botao}>
            {enviando ? 'Registrando…' : 'Já paguei'}
          </button>
          <button type="button" onClick={() => setEtapa('dados')} className="mt-3 w-full text-center text-sm text-[#9a9aa2] underline">
            Voltar e corrigir meus dados
          </button>
        </div>
      </div>
    )
  }

  return (
    <form
      className="space-y-4 rounded-3xl border border-[#26262a] bg-[#111113] p-5 sm:p-7"
      onSubmit={(e) => {
        e.preventDefault()
        const v = validarCompra(d)
        if (!v.ok) return setErro(v.erro)
        setErro(null)
        setEtapa('pix')
        window.scrollTo({ top: (e.currentTarget as HTMLFormElement).getBoundingClientRect().top + window.scrollY - 16, behavior: 'smooth' })
      }}
    >
      <p className={passo}>1. Seus dados</p>
      <div>
        <label className={rotulo} htmlFor="x-barbearia">
          Nome da barbearia
        </label>
        <input id="x-barbearia" className={campo} required maxLength={80} value={d.barbearia} onChange={set('barbearia')} />
      </div>
      <div>
        <label className={rotulo} htmlFor="x-dono">
          Seu nome (dono)
        </label>
        <input id="x-dono" className={campo} required maxLength={80} autoComplete="name" value={d.dono} onChange={set('dono')} />
      </div>
      <div>
        <label className={rotulo} htmlFor="x-zap">
          WhatsApp (com DDD)
        </label>
        <input id="x-zap" className={campo} required inputMode="tel" autoComplete="tel" maxLength={20} value={d.whatsapp} onChange={set('whatsapp')} placeholder="(35) 99999-9999" />
      </div>
      <div>
        <label className={rotulo} htmlFor="x-email">
          E-mail (vai ser o seu login)
        </label>
        <input id="x-email" className={campo} required type="email" autoComplete="email" maxLength={160} value={d.email} onChange={set('email')} />
      </div>
      <div>
        <span className={rotulo} id="x-barb">
          Quantos barbeiros atendem?
        </span>
        <div className="flex items-center gap-2.5" role="group" aria-labelledby="x-barb">
          <button type="button" onClick={() => barbeiros(d.barbeiros - 1)} aria-label="Menos um barbeiro" className="h-14 w-14 shrink-0 rounded-[14px] border border-[#26262a] bg-[#1d1d20] text-2xl font-bold">
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            value={d.barbeiros}
            onChange={(e) => barbeiros(Number(e.target.value))}
            aria-labelledby="x-barb"
            className={`${campo} h-14 text-center font-[family-name:var(--xf-titulo)] text-2xl font-extrabold`}
          />
          <button type="button" onClick={() => barbeiros(d.barbeiros + 1)} aria-label="Mais um barbeiro" className="h-14 w-14 shrink-0 rounded-[14px] border border-[#26262a] bg-[#1d1d20] text-2xl font-bold">
            +
          </button>
        </div>
      </div>
      {/* campo-isca para robôs */}
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={d.site} onChange={set('site')} />
      {erro && (
        <p role="alert" className="rounded-xl border border-[#ff6b6b]/40 bg-[#ff6b6b]/10 p-3 text-sm text-[#ffb4b4]">
          {erro}
        </p>
      )}
      <button type="submit" className={botao}>
        Continuar para o Pix
      </button>
    </form>
  )
}
