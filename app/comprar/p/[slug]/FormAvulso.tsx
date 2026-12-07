'use client'

import { useState } from 'react'

const COR = '#F4B942'

export default function FormAvulso({ slug, rotuloPreco }: { slug: string; rotuloPreco: string }) {
  const [d, setD] = useState({ nome: '', email: '', whatsapp: '', site: '' })
  const [erro, setErro] = useState<string | null>(null)
  const [indo, setIndo] = useState(false)
  const set = (k: keyof typeof d) => (e: React.ChangeEvent<HTMLInputElement>) => setD((x) => ({ ...x, [k]: e.target.value }))

  const pagar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro(null)
    setIndo(true)
    try {
      const r = await fetch('/api/comprar/avulso/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, dados: d }),
      })
      const j = (await r.json()) as { ok: boolean; url?: string; erro?: string }
      if (j.ok && j.url) {
        window.location.href = j.url
        return
      }
      setErro(j.erro ?? 'Não deu certo. Tente de novo.')
    } catch {
      setErro('Sem conexão. Tente de novo.')
    }
    setIndo(false)
  }

  const campo = 'min-h-[52px] w-full rounded-2xl border border-white/15 bg-white/[0.06] px-4 text-base text-white placeholder:text-white/40 outline-none focus:border-[#F4B942]'
  return (
    <form onSubmit={pagar} className="space-y-3">
      <input className={campo} value={d.nome} onChange={set('nome')} placeholder="Seu nome completo" autoComplete="name" maxLength={120} required />
      <input className={campo} value={d.email} onChange={set('email')} placeholder="Seu e-mail" type="email" autoComplete="email" maxLength={160} required />
      <input className={campo} value={d.whatsapp} onChange={set('whatsapp')} placeholder="WhatsApp com DDD" inputMode="tel" autoComplete="tel" maxLength={20} required />
      <input className="hidden" tabIndex={-1} autoComplete="off" value={d.site} onChange={set('site')} aria-hidden />
      {erro && (
        <p role="alert" className="rounded-xl bg-red-500/15 px-3.5 py-3 text-sm font-semibold text-red-200">{erro}</p>
      )}
      <button
        type="submit"
        disabled={indo}
        className="flex min-h-[56px] w-full items-center justify-center rounded-2xl px-5 text-base font-extrabold text-[#101828] transition hover:brightness-105 disabled:opacity-60"
        style={{ background: COR }}
      >
        {indo ? 'Abrindo o pagamento…' : `Ir para o pagamento · ${rotuloPreco}`}
      </button>
      <p className="text-center text-xs text-white/55">Pix ou cartão · pagamento seguro pela InfinitePay</p>
    </form>
  )
}
