'use client'

import { useState } from 'react'
import { enviarPedidoExtrafix } from './acoes'

type Props = { pixKey: string; pixReceiver: string; pixQrImageUrl: string; pixPaymentUrl: string; preco: string }

const campo = 'w-full min-h-[48px] rounded-xl border border-[#26262a] bg-[#0B0B0C] px-4 text-base text-white placeholder:text-[#6b6b75] focus:border-[#39FF14] focus:outline-none'
const rotulo = 'mb-1.5 block text-sm font-semibold text-[#c4c4cc]'
const passo = 'mb-3 text-xs font-bold uppercase tracking-[0.18em] text-[#39FF14]'

/** Formulário de compra do Extrafix: dados, Pix (o mesmo do Tarefix) e "já paguei". */
export function FormCompraExtrafix({ pixKey, pixReceiver, pixQrImageUrl, pixPaymentUrl, preco }: Props) {
  const [d, setD] = useState({ nome: '', email: '', whatsapp: '', empresa: '', payer: '', site: '' })
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [pronto, setPronto] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const semPix = !pixKey && !pixPaymentUrl
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value })

  async function copiar() {
    try {
      await navigator.clipboard.writeText(pixKey)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2200)
    } catch {
      setErro('Não consegui copiar. Selecione a chave e copie.')
    }
  }

  if (pronto) {
    return (
      <div className="rounded-3xl border border-[#26262a] bg-[#111113] p-7 text-center">
        <p className="font-[family-name:var(--xf-titulo)] text-4xl font-extrabold text-[#39FF14]">+1 barbearia vendendo mais</p>
        <h3 className="mt-4 text-2xl font-bold">Pedido recebido!</h3>
        <p className="mt-2 text-[#c4c4cc]">
          Assim que o Pix for conferido, você recebe no <b className="text-white">WhatsApp {d.whatsapp}</b> o link, o e-mail e a senha para entrar no Extrafix.
        </p>
      </div>
    )
  }

  return (
    <form
      className="space-y-7 rounded-3xl border border-[#26262a] bg-[#111113] p-5 sm:p-8"
      onSubmit={async (e) => {
        e.preventDefault()
        setErro(null)
        setEnviando(true)
        try {
          const r = await enviarPedidoExtrafix(d)
          if (r.ok) setPronto(true)
          else setErro(r.erro)
        } catch {
          setErro('Sem conexão. Tente de novo.')
        }
        setEnviando(false)
      }}
    >
      <div>
        <p className={passo}>1. Seus dados</p>
        <div className="space-y-3">
          <div>
            <label className={rotulo} htmlFor="x-nome">Seu nome</label>
            <input id="x-nome" className={campo} required maxLength={80} autoComplete="name" value={d.nome} onChange={set('nome')} />
          </div>
          <div>
            <label className={rotulo} htmlFor="x-empresa">Nome da barbearia</label>
            <input id="x-empresa" className={campo} required maxLength={80} value={d.empresa} onChange={set('empresa')} placeholder="Ex.: Barbearia Navalha" />
          </div>
          <div>
            <label className={rotulo} htmlFor="x-zap">WhatsApp (com DDD)</label>
            <input id="x-zap" className={campo} required inputMode="tel" autoComplete="tel" maxLength={20} value={d.whatsapp} onChange={set('whatsapp')} placeholder="(11) 91234-5678" />
          </div>
          <div>
            <label className={rotulo} htmlFor="x-email">E-mail (vai ser o seu login)</label>
            <input id="x-email" className={campo} required type="email" autoComplete="email" maxLength={160} value={d.email} onChange={set('email')} />
          </div>
          {/* campo-isca para robôs */}
          <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={d.site} onChange={set('site')} />
        </div>
      </div>

      <div>
        <p className={passo}>2. Faça o Pix de {preco}</p>
        {semPix ? (
          <p className="rounded-xl bg-[#18181b] p-4 text-sm text-[#c4c4cc]">O pagamento está temporariamente indisponível. Chame no WhatsApp.</p>
        ) : (
          <div className="space-y-3">
            {pixPaymentUrl && (
              <a href={pixPaymentUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#39FF14] px-5 font-bold text-[#0B0B0C]">
                Pagar {preco} com Pix ↗
              </a>
            )}
            {pixQrImageUrl && (
              <div className="mx-auto w-fit rounded-2xl bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={pixQrImageUrl} alt="QR Code do Pix" className="h-44 w-44" />
              </div>
            )}
            {pixKey && (
              <div>
                <label className={rotulo} htmlFor="x-pix">Ou copie a chave Pix</label>
                <div className="flex gap-2">
                  <input id="x-pix" readOnly value={pixKey} className={`${campo} min-w-0 flex-1 font-mono`} onFocus={(e) => e.currentTarget.select()} />
                  <button type="button" onClick={copiar} className="min-h-[48px] shrink-0 rounded-xl border border-[#26262a] px-4 font-bold text-white hover:border-[#39FF14]">
                    {copiado ? 'Copiada ✓' : 'Copiar'}
                  </button>
                </div>
                {pixReceiver && (
                  <p className="mt-1.5 text-sm text-[#9a9aa2]">
                    Confira no banco: <b className="text-white">{pixReceiver}</b> · {preco}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <p className={passo}>3. Avise que pagou</p>
        <details className="mb-3">
          <summary className="cursor-pointer text-sm text-[#9a9aa2] underline decoration-dotted">O Pix foi feito em outro nome? Informe aqui</summary>
          <input className={`${campo} mt-2`} maxLength={120} value={d.payer} onChange={set('payer')} placeholder="Nome de quem fez o Pix" />
        </details>
        {erro && (
          <p role="alert" className="mb-3 rounded-xl border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">
            {erro}
          </p>
        )}
        <button type="submit" disabled={enviando || semPix} className="flex min-h-[56px] w-full items-center justify-center rounded-xl bg-[#39FF14] px-5 text-lg font-bold text-[#0B0B0C] disabled:opacity-60">
          {enviando ? 'Enviando…' : 'Já fiz o Pix: quero meu Extrafix'}
        </button>
        <p className="mt-2 text-center text-xs text-[#9a9aa2]">O acesso é liberado assim que o Pix for conferido e chega no seu WhatsApp. Vale por 1 ano.</p>
      </div>
    </form>
  )
}
