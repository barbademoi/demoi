import Link from 'next/link'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { contaParaCompra } from '@/lib/compra/pedido'
import { situacaoDosApps } from '@/lib/compra/comboServidor'
import { limparItens, type ItemCombo } from '@/lib/compra/combo'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
import LojaApps from './LojaApps'
import EventoPixel from '@/components/meta/EventoPixel'

/**
 * /comprar/apps · LOJA DE APPS DO CLIENTE (a esteira).
 * Quem já tem um app leva os outros com o preço de cliente (o Extrafix
 * sempre R$ 67) e desconto no combo: 2 apps, 15%; 3 ou mais, 20%. Tudo entra
 * na conta logada, num pagamento só. ?apps=tarefix,extrafix já deixa
 * marcado; ?o= mede de onde veio.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Apps da sua barbearia · combos com desconto',
  robots: { index: false, follow: false },
}

type Busca = { apps?: string; o?: string }

export default async function ComprarApps({ searchParams }: { searchParams: Busca }) {
  const { data: { user } } = await createClient().auth.getUser()
  const conta = await contaParaCompra(user)
  const s = conta ? await situacaoDosApps(conta) : null
  const pedidos = limparItens(String(searchParams.apps ?? '').split(','))
  const inicial: ItemCombo[] = s ? (pedidos.filter((i) => s.disponiveis.includes(i)).length ? pedidos.filter((i) => s.disponiveis.includes(i)) : s.disponiveis) : []
  const voltar = s?.clienteBarbermeta ? '/dashboard' : '/tarefix/painel'
  const origem = String(searchParams.o ?? '').slice(0, 40) || undefined

  return (
    <div className="min-h-screen bg-[#07111F] text-white">
      <EventoPixel evento="ViewContent" dados={{ content_name: 'Loja de apps (combos)', content_ids: ['combo'], content_type: 'product_group', currency: 'BRL' }} />
      <header className="border-b border-white/10 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
          <Link href={conta ? voltar : '/'} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#B8C3D1] hover:text-white">
            ← Voltar
          </Link>
          <p className="text-lg font-bold tracking-[-0.02em]">Apps da barbearia</p>
          <span className="w-14" aria-hidden />
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6 sm:py-14">
        {!conta || !s ? (
          <div className="space-y-5 text-center">
            <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em]">Entre na sua conta para ver os combos</h1>
            <p className="leading-relaxed text-[#B8C3D1]">Os apps entram na conta que você já usa, com o mesmo login. Entre por onde você costuma entrar:</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Link href="/login" className="flex min-h-[54px] items-center justify-center rounded-2xl bg-[#F4B942] px-5 font-extrabold text-[#101828]">
                Entrar no BarberMeta
              </Link>
              <Link href="/tarefix/entrar" className="flex min-h-[54px] items-center justify-center rounded-2xl bg-[#6E56FF] px-5 font-extrabold text-white">
                Entrar no Tarefix ou Extrafix
              </Link>
            </div>
          </div>
        ) : s.disponiveis.length === 0 ? (
          <div className="space-y-5 text-center">
            <p className="text-4xl" aria-hidden>
              🏆
            </p>
            <h1 className="text-balance text-3xl font-bold leading-tight tracking-[-0.03em]">Sua barbearia já tem todos os apps</h1>
            <p className="leading-relaxed text-[#B8C3D1]">
              {s.barbermetaVencido ? 'Só falta renovar o BarberMeta, que venceu.' : 'Quer usar em mais de uma barbearia? Dá para adicionar unidades no mesmo login.'}
            </p>
            <Link href={s.barbermetaVencido ? '/comprar' : s.clienteBarbermeta ? '/unidades?o=loja-completa' : voltar} className="mx-auto flex min-h-[54px] max-w-sm items-center justify-center rounded-2xl bg-[#F4B942] px-5 font-extrabold text-[#101828]">
              {s.barbermetaVencido ? 'Renovar o BarberMeta' : s.clienteBarbermeta ? 'Adicionar unidade · R$ 67 por ano' : 'Voltar para o painel'}
            </Link>
          </div>
        ) : (
          <>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#F4B942]">Preço de cliente</p>
            <h1 className="mt-3 text-balance text-4xl font-bold leading-tight tracking-[-0.035em]">Complete a sua barbearia com os apps que faltam</h1>
            <p className="mt-3 text-base leading-relaxed text-[#B8C3D1]">
              Mesmo login, mesma senha. Levando 2 apps, você paga 15% menos; com 3 ou mais, 20% menos. Um pagamento só, sem mensalidade.
            </p>
            <div className="mt-8">
              <LojaApps disponiveis={s.disponiveis} tem={s.tem} inicial={inicial} email={conta.email} origem={origem} />
            </div>
            {s.clienteBarbermeta && !s.barbermetaVencido && (
              <Link href="/unidades?o=loja" className="mt-6 block rounded-2xl border border-dashed border-white/20 px-5 py-4 text-sm leading-relaxed text-[#C9D4E0] transition hover:border-white/40">
                <b className="text-white">Tem outra barbearia?</b> Coloque no mesmo login do BarberMeta por R$ 67 por ano: equipe, metas e relatórios separados. <span className="underline">Adicionar unidade</span>
              </Link>
            )}
            <p className="mt-8 text-center text-sm text-[#9DACBD]">
              Dúvida sobre qual app serve para você?{' '}
              <a className="font-semibold text-white underline" href={ZAP_SUPORTE_COMPRA} target="_blank" rel="noopener noreferrer">
                Me chama no WhatsApp
              </a>
            </p>
          </>
        )}
      </main>
    </div>
  )
}
