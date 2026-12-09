'use client'

import { useFormState, useFormStatus } from 'react-dom'
import { criarAdmin2, trocarSenhaAdmin2, type EstadoAdmin2 } from './acoes'

function Enviar({ rotulo }: { rotulo: string }) {
  const { pending } = useFormStatus()
  return (
    <button type="submit" disabled={pending} className="btn-primary !px-4 !py-2.5 text-sm disabled:opacity-60">
      {pending ? 'Salvando…' : rotulo}
    </button>
  )
}

function Aviso({ estado }: { estado: EstadoAdmin2 }) {
  if (!estado) return null
  return (
    <p role="status" className={`text-sm ${estado.ok ? 'text-fire-verde' : 'text-fire-vermelho'}`}>{estado.msg}</p>
  )
}

function CamposSenha() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className="text-xs font-semibold text-fire-suave">Senha (8 ou mais)</span>
        <input name="senha" type="password" required minLength={8} autoComplete="new-password" className="input mt-1 h-11 w-full px-3" />
      </label>
      <label className="block">
        <span className="text-xs font-semibold text-fire-suave">Repita a senha</span>
        <input name="confirmar" type="password" required minLength={8} autoComplete="new-password" className="input mt-1 h-11 w-full px-3" />
      </label>
    </div>
  )
}

export function CriarAdmin2({ emailSugerido }: { emailSugerido: string }) {
  const [estado, acao] = useFormState(criarAdmin2, null)
  return (
    <form action={acao} className="space-y-3">
      <label className="block">
        <span className="text-xs font-semibold text-fire-suave">E-mail do admin 2</span>
        <input name="email" type="email" required defaultValue={emailSugerido} autoComplete="off" className="input mt-1 h-11 w-full px-3" />
        <span className="mt-1 block text-xs text-fire-suave">Com “+admin2” o Gmail entrega na sua caixa de sempre.</span>
      </label>
      <CamposSenha />
      <div className="flex flex-wrap items-center gap-3">
        <Enviar rotulo="Criar o admin 2" />
        <Aviso estado={estado} />
      </div>
    </form>
  )
}

export function TrocarSenhaAdmin2() {
  const [estado, acao] = useFormState(trocarSenhaAdmin2, null)
  return (
    <form action={acao} className="space-y-3">
      <CamposSenha />
      <div className="flex flex-wrap items-center gap-3">
        <Enviar rotulo="Trocar a senha" />
        <Aviso estado={estado} />
      </div>
    </form>
  )
}
