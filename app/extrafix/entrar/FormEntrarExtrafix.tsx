'use client'

import { useState } from 'react'
import { createTarefixClient } from '@/lib/tarefix/supabase/client'

const campo = 'w-full min-h-[48px] rounded-xl border border-[#26262a] bg-[#0B0B0C] px-4 text-base text-white focus:border-[#39FF14] focus:outline-none'

/** Login do dono no Extrafix (mesma conta do Tarefix); depois abre o painel de vendas. */
export function FormEntrarExtrafix({ semAcesso }: { semAcesso: boolean }) {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(semAcesso ? 'Esta conta não tem acesso ao Extrafix. Entre com a conta de dono.' : null)
  const [carregando, setCarregando] = useState(false)

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setCarregando(true)
    const { error } = await createTarefixClient().auth.signInWithPassword({ email: email.trim(), password: senha })
    if (error) {
      setCarregando(false)
      setErro(/invalid/i.test(error.message) ? 'E-mail ou senha incorretos.' : error.message)
      return
    }
    // navegação completa para o servidor ler os cookies novos
    window.location.href = new URLSearchParams(window.location.search).get('app') === 'extrafix' ? '/tarefix/painel/vendas?app=extrafix' : '/tarefix/painel/vendas'
  }

  return (
    <form onSubmit={entrar} className="space-y-4 rounded-3xl border border-[#26262a] bg-[#111113] p-6">
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-[#c4c4cc]" htmlFor="xe-email">E-mail</label>
        <input id="xe-email" type="email" autoComplete="email" required className={campo} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div>
        <label className="mb-1.5 block text-sm font-semibold text-[#c4c4cc]" htmlFor="xe-senha">Senha</label>
        <input id="xe-senha" type="password" autoComplete="current-password" required className={campo} value={senha} onChange={(e) => setSenha(e.target.value)} />
      </div>
      {erro && (
        <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">
          {erro}
        </p>
      )}
      <button type="submit" disabled={carregando} className="flex min-h-[52px] w-full items-center justify-center rounded-xl bg-[#39FF14] font-bold text-[#0B0B0C] disabled:opacity-60">
        {carregando ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  )
}
