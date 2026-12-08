import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { contaParaCompra, jaTemProduto } from '@/lib/compra/pedido'
import FormCheckout from '@/components/comprar/FormCheckout'
import { PRODUTO } from '@/lib/compra/produtos'
import EventoPixel from '@/components/meta/EventoPixel'
import { compraDaVenda, dadosDaCompra } from '@/lib/meta/eventos'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'

/**
 * /comprar/plus · CHECKOUT PRÓPRIO DO PLUS (Financeiro + Feedback Premiado,
 * R$ 29 uma vez). Antes ia para a Hotmart. O Plus entra na conta logada, então
 * aqui só há o botão: os dados vêm da conta. Sem sessão, vai para o login.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'BarberMeta Plus · Financeiro + Feedback Premiado',
  robots: { index: false, follow: false },
}

const MODULOS = [
  { nome: 'Controle Financeiro', texto: 'Caixa, contas a pagar e a receber, folha da equipe (puxa sozinha) e fluxo de caixa.' },
  { nome: 'Feedback Premiado', texto: 'Link para o cliente avaliar, brinde sorteado e quem gostou vai direto para o Google.' },
]

export default async function ComprarPlus() {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) redirect('/login')
  const conta = await contaParaCompra(user)
  const semBarberMeta = !conta?.clienteBarbermeta
  const jaTem = conta && !semBarberMeta ? await jaTemProduto('plus', conta.email.toLowerCase(), conta) : null

  return (
    <div className="min-h-screen bg-[#07111F] text-white">
      <EventoPixel evento="ViewContent" dados={dadosDaCompra(compraDaVenda({ produto: 'plus', valor_centavos: PRODUTO['plus'].centavos }))} />
      <header className="border-b border-white/10 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
          <Link href="/dashboard" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#B8C3D1] hover:text-white">
            ← Voltar
          </Link>
          <p className="flex items-center gap-2 text-lg font-bold tracking-[-0.02em]">
            <LogoBarberMeta altura={28} /> <span className="text-[#D4A85A]">Plus</span>
          </p>
          <span className="w-14" aria-hidden />
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#D4A85A]">Os 2 módulos premium</p>
        <h1 className="mt-3 text-balance text-4xl font-bold leading-tight tracking-[-0.035em]">Financeiro + Feedback Premiado por R$ 29</h1>
        <p className="mt-3 text-base leading-relaxed text-[#B8C3D1]">Pagamento único, sem mensalidade. Libera na hora, na conta em que você está logado.</p>

        <ul className="mt-8 space-y-3">
          {MODULOS.map((m) => (
            <li key={m.nome} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <p className="font-bold">
                <span aria-hidden className="mr-2 text-[#D4A85A]">
                  ✓
                </span>
                {m.nome}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#B8C3D1]">{m.texto}</p>
            </li>
          ))}
        </ul>

        <div className="mt-8 rounded-3xl border-2 border-[#D4A85A]/60 bg-[#101828] p-6">
          {semBarberMeta ? (
            <div className="space-y-4 text-center">
              <p className="leading-relaxed text-[#B8C3D1]">O Plus é um complemento do BarberMeta. Primeiro ative o BarberMeta na sua conta, depois volte aqui.</p>
              <Link href="/comprar" className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#F4B942] px-5 text-base font-extrabold text-[#101828]">
                Conhecer o BarberMeta
              </Link>
            </div>
          ) : jaTem ? (
            <div className="space-y-4 text-center">
              <p className="text-3xl" aria-hidden>
                ⭐
              </p>
              <p className="leading-relaxed text-[#B8C3D1]">{jaTem}</p>
              <Link href="/dashboard/financeiro" className="flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#D4A85A] px-5 text-base font-extrabold text-[#101828]">
                Abrir o Financeiro
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-end justify-between gap-3">
                <p className="text-5xl font-bold leading-none">R$ 29</p>
                <p className="pb-1 text-sm font-semibold text-[#9DACBD]">uma vez só</p>
              </div>
              <p className="mt-3 break-all text-sm text-[#9DACBD]">Conta: {conta?.email}</p>
              <FormCheckout produto="plus" tema="escuro" soBotao botao="Desbloquear o Plus · R$ 29" className="mt-5" />
            </>
          )}
        </div>
      </main>
    </div>
  )
}
