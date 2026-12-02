import Link from 'next/link'
import { redirect } from 'next/navigation'
import { sessaoDono } from '@/lib/tarefix/dono'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { FormEntrarExtrafix } from './FormEntrarExtrafix'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Entrar' }

export default async function EntrarExtrafix({ searchParams }: { searchParams: { app?: string } }) {
  const s = await sessaoDono()
  if (s === 'suspenso') redirect('/tarefix/sem-acesso?motivo=suspenso')
  // ?app=extrafix: aberto pelo app Extrafix da tela inicial (o painel grava a marca)
  if (s !== 'sem-login' && s !== 'sem-acesso') redirect(searchParams.app === 'extrafix' ? '/tarefix/painel/vendas?app=extrafix' : '/tarefix/painel/vendas')

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <LogoExtrafix tamanho={40} />
        <p className="text-[#9a9aa2]">plano de vendas de extras pra barbearia</p>
      </div>
      <FormEntrarExtrafix semAcesso={s === 'sem-acesso'} />
      <p className="text-center text-sm text-[#9a9aa2]">
        Ainda não tem?{' '}
        <Link href="/extrafix" className="font-bold text-[#39FF14] underline">
          Conheça o Extrafix
        </Link>
      </p>
      <p className="text-center text-sm text-[#6b6b75]">Barbeiro? Use o link que você recebeu.</p>
    </main>
  )
}
