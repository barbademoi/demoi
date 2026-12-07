'use client'

import { useEffect, useState, type CSSProperties } from 'react'
import { infoDaCompra, type ProdutoCompra } from '@/lib/compra/produtos'
import type { AppUnidade } from '@/lib/tarefix/unidades'

/**
 * FORMULÁRIO DO CHECKOUT PRÓPRIO (Tarefix, unidade extra, BarberMeta e Plus).
 * "Ir para o pagamento" abre o checkout da InfinitePay (Pix ou cartão);
 * pagou, o acesso é liberado sozinho e aparece na volta. Se o checkout não
 * abrir, mostra o Pix com o valor certo e o "Já fiz o Pix" (o admin libera).
 */
type Tema = 'claro' | 'escuro'
type Props = {
  produto: ProdutoCompra
  tema: Tema
  /** texto do botão (padrão: "Ir para o pagamento · R$ 97") */
  botao?: string
  /** rótulo do campo da empresa */
  campoEmpresa?: string
  inicial?: { nome?: string | null; empresa?: string | null; whatsapp?: string | null }
  /** conta logada: o acesso vai para este e-mail */
  emailFixo?: string | null
  origem?: string
  /** Plus e unidade extra: só o botão (os dados vêm da conta) */
  soBotao?: boolean
  /** campos a mais do pedido (unidade extra: tipo, nome, apps, copiar…) */
  extras?: Record<string, unknown>
  /** unidade extra: a marca da compra (só Extrafix sai com as cores dele) */
  marcaUnidade?: AppUnidade | null
  /** o que o Pix de reserva libera ("criar a unidade", "renovar o Tarefix") */
  fazer?: string
  className?: string
}

const PALETA: Record<Tema, { caixa: CSSProperties; texto: string; suave: string; campo: CSSProperties; caixaPix: CSSProperties }> = {
  claro: {
    caixa: { background: '#FFFFFF', border: '1px solid #E6E3F0', color: '#17152B' },
    texto: '#17152B',
    suave: '#6B6880',
    campo: { background: '#F7F6FB', border: '1px solid #DDD9EA', color: '#17152B' },
    caixaPix: { background: '#F7F6FB', border: '1px solid #E6E3F0' },
  },
  escuro: {
    caixa: { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', color: '#FFFFFF' },
    texto: '#FFFFFF',
    suave: 'rgba(255,255,255,0.66)',
    campo: { background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.16)', color: '#FFFFFF' },
    caixaPix: { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)' },
  },
}

type Pix = { rotulo: string; copiaECola: string; qr: string; recebedor: string }

export default function FormCheckout({ produto, tema, botao, campoEmpresa, inicial, emailFixo, origem, soBotao = false, extras, marcaUnidade, fazer, className = '' }: Props) {
  const p = infoDaCompra(produto, marcaUnidade)
  const c = PALETA[tema]
  const [d, setD] = useState({ nome: inicial?.nome ?? '', empresa: inicial?.empresa ?? '', whatsapp: inicial?.whatsapp ?? '', email: emailFixo ?? '', payer: '', site: '' })
  const [o, setO] = useState(origem ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  const [pix, setPix] = useState<Pix | null>(null)
  const [enviado, setEnviado] = useState(false)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (origem) return
    // ?o= (links nossos) ou, sem ele, a campanha do anúncio (utm)
    const q = new URLSearchParams(window.location.search)
    const v = q.get('o') || [q.get('utm_source'), q.get('utm_campaign')].filter(Boolean).join('-')
    if (v) setO(v)
  }, [origem])

  const dados = () => ({ ...d, ...extras, email: emailFixo ?? d.email, origem: o })
  const ehUnidade = produto === 'unidade'
  // o que o Pix de reserva libera (unidade: "criar a unidade"; renovação do Tarefix: "renovar o Tarefix")
  const acao = fazer ?? (ehUnidade ? 'criar a unidade' : null)
  const botaoPrincipal: CSSProperties = { background: p.cor, color: p.corTexto }

  async function postar<T>(url: string, corpo: unknown): Promise<T> {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
    return (await r.json()) as T
  }

  async function pagar(e?: React.FormEvent) {
    e?.preventDefault()
    setErro(null)
    setIndo(true)
    try {
      const r = await postar<{ ok: boolean; url?: string; semCheckout?: boolean; erro?: string }>('/api/comprar/checkout', { produto, dados: dados() })
      if (r.ok && r.url) {
        window.location.href = r.url
        return
      }
      if (r.semCheckout) {
        const x = await postar<{ ok: boolean; erro?: string } & Partial<Pix>>('/api/comprar/pix', { produto, dados: dados() })
        if (x.ok && x.copiaECola) setPix({ rotulo: x.rotulo ?? p.rotulo, copiaECola: x.copiaECola, qr: x.qr ?? '', recebedor: x.recebedor ?? '' })
        else setErro(x.erro ?? 'O pagamento está indisponível agora. Me chama no WhatsApp.')
      } else {
        setErro(r.erro ?? 'Não deu certo. Tente de novo.')
      }
    } catch {
      setErro('Sem conexão. Tente de novo.')
    }
    setIndo(false)
  }

  async function jaFizPix() {
    setErro(null)
    setIndo(true)
    try {
      const r = await postar<{ ok: boolean; erro?: string }>('/api/comprar/registrar', { produto, dados: dados() })
      if (r.ok) setEnviado(true)
      else setErro(r.erro ?? 'Não deu certo. Tente de novo.')
    } catch {
      setErro('Sem conexão. Tente de novo.')
    }
    setIndo(false)
  }

  async function copiar() {
    if (!pix) return
    try {
      await navigator.clipboard.writeText(pix.copiaECola)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2200)
    } catch {
      setErro('Não consegui copiar. Toque no código e copie.')
    }
  }

  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: e.target.value })
  const rotulo = 'mb-1.5 block text-sm font-semibold'
  const campo = 'block w-full rounded-xl px-3.5 py-3 text-base outline-none transition focus:ring-2'
  const caixa = `rounded-3xl p-5 sm:p-7 ${className}`
  const msgErro = erro && (
    <p role="alert" className="rounded-xl px-3.5 py-3 text-sm font-semibold" style={{ background: 'rgba(239,68,68,0.12)', color: tema === 'claro' ? '#B42318' : '#FCA5A5' }}>
      {erro}
    </p>
  )

  if (enviado) {
    return (
      <div className={`${caixa} text-center`} style={c.caixa}>
        <p className="text-5xl" aria-hidden>
          🎉
        </p>
        <h3 className="mt-3 text-2xl font-extrabold">Pedido recebido!</h3>
        <p className="mt-2 leading-relaxed" style={{ color: c.suave }}>
          {acao ? `Assim que eu conferir o Pix, vou ${acao} e o aviso chega no seu e-mail.` : `Assim que eu conferir o Pix, o acesso é liberado e chega no seu e-mail${d.whatsapp ? ' e no seu WhatsApp' : ''}.`}
        </p>
      </div>
    )
  }

  if (pix) {
    return (
      <div className={`${caixa} space-y-4`} style={c.caixa}>
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.16em]" style={{ color: p.cor }}>
            Pague com Pix
          </p>
          <h3 className="mt-1 text-2xl font-extrabold">Pix de {pix.rotulo}</h3>
          <p className="mt-1 text-sm" style={{ color: c.suave }}>
            O pagamento com cartão está fora do ar agora. Pague pelo Pix abaixo e toque em “Já fiz o Pix”.
          </p>
        </div>
        {pix.qr && (
          <div className="mx-auto w-fit rounded-2xl bg-white p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pix.qr} alt="QR Code do Pix" className="h-48 w-48" />
          </div>
        )}
        <div className="rounded-2xl p-3" style={c.caixaPix}>
          <p className="break-all font-mono text-xs leading-relaxed" style={{ color: c.suave }}>
            {pix.copiaECola}
          </p>
          <button type="button" onClick={copiar} className="mt-3 min-h-[44px] w-full rounded-xl text-sm font-bold" style={{ ...c.campo }}>
            {copiado ? 'Código copiado ✓' : 'Copiar o Pix copia e cola'}
          </button>
          {pix.recebedor && (
            <p className="mt-2 text-center text-xs" style={{ color: c.suave }}>
              Confira no banco: <b>{pix.recebedor}</b> · {pix.rotulo}
            </p>
          )}
        </div>
        <details>
          <summary className="cursor-pointer text-sm underline decoration-dotted" style={{ color: c.suave }}>
            O Pix foi feito em outro nome? Informe aqui
          </summary>
          <input className={`${campo} mt-2`} style={c.campo} maxLength={120} value={d.payer} onChange={set('payer')} placeholder="Nome de quem fez o Pix" />
        </details>
        {msgErro}
        <button type="button" onClick={jaFizPix} disabled={indo} className="flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-base font-extrabold transition hover:brightness-105 disabled:opacity-60" style={botaoPrincipal}>
          {indo ? 'Enviando…' : acao ? `Já fiz o Pix: ${acao}` : 'Já fiz o Pix: quero meu acesso'}
        </button>
      </div>
    )
  }

  if (soBotao) {
    return (
      <div className={className}>
        {msgErro}
        <button type="button" onClick={() => pagar()} disabled={indo} className="mt-2 flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-base font-extrabold transition hover:brightness-105 disabled:opacity-60" style={botaoPrincipal}>
          {indo ? 'Abrindo o pagamento…' : (botao ?? `Pagar ${p.rotulo}`)}
        </button>
        <p className="mt-2 text-center text-xs" style={{ color: c.suave }}>
          Pix ou cartão, no checkout seguro da InfinitePay. Libera na hora.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={pagar} className={`${caixa} space-y-4`} style={c.caixa}>
      <div>
        <label className={rotulo} htmlFor="ck-nome">
          Seu nome
        </label>
        <input id="ck-nome" className={campo} style={c.campo} required maxLength={80} autoComplete="name" value={d.nome} onChange={set('nome')} />
      </div>
      <div>
        <label className={rotulo} htmlFor="ck-empresa">
          {campoEmpresa ?? (produto === 'barbermeta' ? 'Nome da barbearia' : 'Nome da empresa ou negócio')}
        </label>
        <input id="ck-empresa" className={campo} style={c.campo} required maxLength={80} value={d.empresa} onChange={set('empresa')} />
      </div>
      <div>
        <label className={rotulo} htmlFor="ck-zap">
          WhatsApp (com DDD)
        </label>
        <input id="ck-zap" className={campo} style={c.campo} required inputMode="tel" autoComplete="tel" maxLength={20} value={d.whatsapp} onChange={set('whatsapp')} placeholder="(11) 91234-5678" />
      </div>
      <div>
        <label className={rotulo} htmlFor="ck-email">
          E-mail {emailFixo ? '(a sua conta)' : '(vai ser o seu login)'}
        </label>
        <input
          id="ck-email"
          className={campo}
          style={{ ...c.campo, ...(emailFixo ? { opacity: 0.75 } : {}) }}
          required
          type="email"
          autoComplete="email"
          maxLength={160}
          value={emailFixo ?? d.email}
          onChange={set('email')}
          readOnly={Boolean(emailFixo)}
        />
        {emailFixo && (
          <p className="mt-1 text-xs" style={{ color: c.suave }}>
            O acesso entra na conta em que você está logado.
          </p>
        )}
      </div>
      {/* campo-isca para robôs */}
      <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" value={d.site} onChange={set('site')} />
      {msgErro}
      <button type="submit" disabled={indo} className="flex min-h-[54px] w-full items-center justify-center rounded-2xl px-4 text-base font-extrabold transition hover:brightness-105 disabled:opacity-60" style={botaoPrincipal}>
        {indo ? 'Abrindo o pagamento…' : (botao ?? `Ir para o pagamento · ${p.rotulo}`)}
      </button>
      <p className="text-center text-xs leading-relaxed" style={{ color: c.suave }}>
        Pix ou cartão, no checkout seguro da InfinitePay. Pagou, o acesso aparece na hora e chega no seu e-mail.
      </p>
    </form>
  )
}
