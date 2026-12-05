import { exigirDono } from '@/lib/tarefix/dono'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { carregarVendasDia } from '@/lib/tarefix/vendasPainel'
import { entregasDasVendas } from '@/lib/tarefix/entregas'
import { DIAS_PARA_TRAS, TelaHojeVendas } from './TelaHojeVendas'
import { AvisosVendaNoApp } from '@/components/extrafix/AvisosVendaNoApp'
import { ReenviarVendas } from '@/components/extrafix/ReenviarVendas'
import { ExtrafixBloqueado } from './Bloqueado'
import Link from 'next/link'
import { extrafixLiberado, extrafixVencido, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { BoasVindasExtrafix } from '@/components/extrafix/BoasVindasExtrafix'

export const metadata = { title: 'EXTRAFIX · Hoje' }
export const dynamic = 'force-dynamic'

export default async function VendasHoje({ searchParams }: { searchParams: { d?: string } }) {
  const { empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const hoje = hojeSP()
  const d = searchParams.d
  const dia = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < hoje && d >= somarDias(hoje, -DIAS_PARA_TRAS) ? d : hoje
  const v = await carregarVendasDia(empresa.id, dia)
  // hoje: se o aviso de cada venda chegou no celular do dono (e o botão de reenviar)
  const entregas = dia === hoje ? await entregasDasVendas(empresa.id, v.feed.map((f) => f.id), `${somarDias(hoje, -1)}T00:00:00Z`) : undefined
  const tela = (
    <>
      <TelaHojeVendas v={v} hoje={hoje} entregas={entregas} />
      {dia === hoje && <ReenviarVendas />}
    </>
  )
  // gravação pronta: card "Implantação gravada" pra todos os compradores
  const gravada = Boolean((await lerConfigExtrafix()).video)
  const comprador = !tarefixLiberado(empresa) || Boolean(empresa.extrafix_ate)
  // aviso grande de boas-vindas (Como usar + implantação ao vivo); some depois da segunda
  const boasVindas = comprador ? <BoasVindasExtrafix video={gravada} /> : null
  const card =
    gravada && comprador ? (
      <CardGravacao titulo="Implantação gravada" texto="Do catálogo ao plano de cada barbeiro. Toque para assistir." />
    ) : !tarefixLiberado(empresa) ? (
      <CardGravacao titulo="Como montar o seu plano" texto="A gravação da implantação" />
    ) : null
  // usa os dois produtos: as vendas chegam no app Extrafix, as tarefas no Tarefix
  if (tarefixLiberado(empresa))
    return (
      <>
        {boasVindas}
        <AvisosVendaNoApp />
        {card}
        {tela}
      </>
    )
  return (
    <>
      {boasVindas}
      {card}
      {tela}
    </>
  )
}

function CardGravacao({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Link href="/tarefix/painel/vendas/como-montar" className="mb-4 flex items-center gap-3 rounded-2xl bg-[#0B0B0C] px-4 py-3 text-white">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#39FF14] text-[#0B0B0C]" aria-hidden>
        ▶
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold">{titulo}</span>
        <span className="block text-sm text-white/65">{texto}</span>
      </span>
      <span aria-hidden className="text-xl text-[#39FF14]">
        ›
      </span>
    </Link>
  )
}
