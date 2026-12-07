import Link from 'next/link'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { contaParaCompra } from '@/lib/compra/pedido'
import { PRODUTO, dataCurta } from '@/lib/compra/produtos'
import EventoPixel from '@/components/meta/EventoPixel'
import { compraDaVenda, dadosDaCompra } from '@/lib/meta/eventos'
import FormCheckout from '@/components/comprar/FormCheckout'
import AvisoVincularUnidade from '@/components/comprar/AvisoVincularUnidade'

/**
 * /comprar · CHECKOUT PRÓPRIO DO BARBERMETA (1 ano por R$ 97).
 * Antes levava à Hotmart; agora o pagamento é pela InfinitePay (Pix ou
 * cartão) e a conta é liberada sozinha (lib/compra). Logado, vira a
 * renovação: +1 ano na mesma conta. O endereço é o de sempre, então anúncio
 * e material antigo continuam funcionando.
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'BarberMeta · 1 ano de acesso completo por R$ 97',
  description: 'Pagamento único de R$ 97 e 1 ano com tudo incluso: metas, ranking, Brindoleta, Financeiro e Feedback Premiado. Pix ou cartão, com garantia de 30 dias.',
}

const INCLUSO = [
  'Metas por barbeiro e meta coletiva',
  'Ranking, campanhas e premiação',
  'Brindoleta: a roleta de brindes no QR Code',
  'Financeiro da barbearia',
  'Feedback Premiado dos clientes',
  'Link individual para cada barbeiro',
  '8 aulas práticas e comunidade no WhatsApp',
]

export default async function ComprarBarberMeta() {
  const { data: { user } } = await createClient().auth.getUser()
  const conta = await contaParaCompra(user)
  let validoAte: string | null = null
  if (conta?.clienteBarbermeta) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (createAdminClient() as any).from('usuarios').select('valido_ate').eq('id', conta.id).maybeSingle()
    validoAte = (data?.valido_ate as string | null) ?? null
  }
  const vitalicio = conta?.tipoAcesso === 'vitalicio'
  const renovacao = Boolean(conta?.clienteBarbermeta) && !vitalicio
  const ate = dataCurta(validoAte)
  const vencido = validoAte ? new Date(validoAte).getTime() < Date.now() : false

  const titulo = renovacao ? 'Renove o seu BarberMeta por mais 1 ano' : conta ? 'Adicione o BarberMeta à sua conta' : 'Um ano de BarberMeta completo por R$ 97'
  const sub = renovacao
    ? ate
      ? vencido
        ? `Seu acesso venceu em ${ate}. Renovando agora, você volta na hora com tudo como estava.`
        : `Seu acesso vale até ${ate}. Renovando agora, ganha mais 1 ano a partir dessa data.`
      : 'Pagamento único de R$ 97: mais 1 ano com tudo incluso, na mesma conta.'
    : conta
      ? 'O mesmo login que você já usa ganha o BarberMeta: metas, ranking e premiação da equipe.'
      : 'Pagamento único, sem mensalidade. Metas, ranking, Brindoleta, Financeiro, Feedback Premiado, aulas, comunidade e suporte.'

  return (
    <div className="min-h-screen bg-[#07111F] text-white">
      <EventoPixel evento="ViewContent" dados={dadosDaCompra(compraDaVenda({ produto: 'barbermeta', valor_centavos: PRODUTO['barbermeta'].centavos }))} />
      <header className="border-b border-white/10 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <Link href={conta ? '/dashboard' : '/oferta'} className="inline-flex min-h-11 items-center text-sm font-semibold text-[#B8C3D1] hover:text-white">
            ← Voltar
          </Link>
          <p className="text-lg font-bold tracking-[-0.02em]">
            Barber<span className="text-[#F4B942]">Meta</span>
          </p>
          {conta ? (
            <span className="w-14" aria-hidden />
          ) : (
            <Link href="/login" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#B8C3D1] hover:text-white">
              Entrar →
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl gap-10 px-4 py-10 sm:px-6 sm:py-14 md:grid-cols-[1fr_0.95fr] md:items-start">
        <section>
          <span className="inline-flex rounded-full border border-emerald-400/35 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-emerald-300">
            {renovacao ? 'Renovação · pagamento único' : '30 dias de garantia total'}
          </span>
          <h1 className="mt-5 text-balance text-4xl font-bold leading-tight tracking-[-0.035em] sm:text-5xl">{titulo}</h1>
          <p className="mt-4 text-base leading-relaxed text-[#B8C3D1] sm:text-lg">{sub}</p>

          <div className="mt-8 rounded-3xl border-2 border-[#D7A63E] bg-[#101828] p-6 sm:p-7">
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <p className="text-5xl font-bold leading-none">R$ 97</p>
              <p className="pb-1 text-base font-semibold text-[#9DACBD]">à vista, por 1 ano</p>
            </div>
            <p className="mt-3 text-sm font-bold text-emerald-300">Menos de R$ 9 por mês, e não vira mensalidade</p>
            <ul className="mt-6 space-y-2.5">
              {INCLUSO.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-relaxed text-[#E4EAF2]">
                  <span aria-hidden className="mt-0.5 shrink-0 font-bold text-emerald-300">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm font-bold text-emerald-300">✓ Garantia de reembolso por 30 dias</p>
          </div>
        </section>

        <section id="pagar" className="scroll-mt-6">
          {vitalicio ? (
            <div className="rounded-3xl border border-white/12 bg-white/[0.04] p-6 text-center sm:p-8">
              <p className="text-4xl" aria-hidden>
                ⭐
              </p>
              <h2 className="mt-3 text-2xl font-bold">Sua conta é vitalícia</h2>
              <p className="mt-2 leading-relaxed text-[#B8C3D1]">Você já tem o BarberMeta para sempre: não precisa comprar de novo.</p>
              <Link href="/dashboard" className="mt-6 inline-flex min-h-[54px] w-full items-center justify-center rounded-2xl bg-[#F4B942] px-5 text-base font-extrabold text-[#101828]">
                Abrir o BarberMeta
              </Link>
            </div>
          ) : (
            <>
              <h2 className="mb-4 text-xl font-bold">{renovacao ? 'Renovar agora' : 'Seus dados para o acesso'}</h2>
              <FormCheckout
                produto="barbermeta"
                tema="escuro"
                botao={renovacao ? 'Renovar por R$ 97' : 'Quero 1 ano por R$ 97'}
                emailFixo={conta?.email ?? null}
                inicial={{ nome: conta?.nome, empresa: conta?.empresa, whatsapp: conta?.whatsapp }}
              />
            </>
          )}
          <p className="mt-5 text-center text-xs leading-relaxed text-[#8FA0B3]">
            Pagamento processado com segurança pela InfinitePay. Se não gostar dentro de 30 dias, você recebe 100% de volta.
          </p>
          <AvisoVincularUnidade className="mt-6" />
        </section>
      </main>
    </div>
  )
}
