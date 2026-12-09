'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { login } from './actions'
import Chama from '@/components/fire/Chama'
import { proximoValido } from '@/lib/fire/app'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  // veio do app Demôi Fire (a Central do admin): entra e volta para lá
  const [proximo, setProximo] = useState<string | null>(null)
  // Tema do Demôi Fire só quando volta para a Central (o Mais do 2.0 segue no tema de sempre).
  const fire = !!proximo && proximo.startsWith('/admin/vendas')

  useEffect(() => {
    setProximo(proximoValido(new URLSearchParams(window.location.search).get('proximo')))
  }, [])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)
    if (proximo) formData.set('proximo', proximo)

    startTransition(async () => {
      const result = await login(formData)
      if (result?.error) setError(result.error)
    })
  }

  return (
    <main className={`${fire ? 'fire-theme fire-fundo' : 'bm-theme'} min-h-screen flex items-center justify-center px-4`}>
      <div className="w-full max-w-sm animate-fade-in">

        {/* Logo / título */}
        {fire ? (
          <div className="mb-10 flex flex-col items-center text-center">
            <Chama className="mb-3 h-14 w-14 drop-shadow-[0_0_18px_rgba(255,107,26,0.5)]" />
            <h1 className="text-3xl font-bold tracking-tight text-text">
              Demôi <span className="bg-gradient-to-r from-[#FF4D0D] to-[#FFA23A] bg-clip-text text-transparent">Fire</span>
            </h1>
            <p className="mt-1 text-text-muted text-sm font-sans">Acesso do admin</p>
          </div>
        ) : (
          <div className="text-center mb-10">
            <h1 className="mb-3 flex justify-center">
              <LogoBarberMeta altura={44} />
            </h1>
            <p className="text-text-muted text-sm font-sans">
              Acesso do dono da barbearia
            </p>
          </div>
        )}

        {/* Card do formulário */}
        <div className="card p-8">
          <form onSubmit={handleSubmit} className="space-y-5">

            <div>
              <label htmlFor="email" className="label">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                placeholder={fire ? 'seu@email.com' : 'dono@barbearia.com'}
                className="input"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="label !mb-0">Senha</label>
                <Link
                  href="/esqueci-senha"
                  className="text-xs text-text-muted hover:text-text font-sans transition-colors"
                >
                  Esqueci minha senha
                </Link>
              </div>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                placeholder="••••••••"
                className="input"
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm font-sans text-center">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isPending}
              className="btn-primary w-full mt-2"
            >
              {isPending ? 'Entrando…' : 'Entrar'}
            </button>

          </form>
        </div>

        {!fire && (
          <p className="text-center text-text-muted text-xs mt-6 font-sans">
            Barbeiro? Acesse pelo link que o dono te enviou.
          </p>
        )}

      </div>
    </main>
  )
}
