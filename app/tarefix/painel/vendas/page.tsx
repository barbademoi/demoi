import { exigirDono } from '@/lib/tarefix/dono'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { carregarVendasDia } from '@/lib/tarefix/vendasPainel'
import { DIAS_PARA_TRAS, TelaHojeVendas } from './TelaHojeVendas'
import { ExtrafixBloqueado } from './Bloqueado'
import { extrafixLiberado, extrafixVencido } from '@/lib/tarefix/extrafix'

export const metadata = { title: 'EXTRAFIX · Hoje' }
export const dynamic = 'force-dynamic'

export default async function VendasHoje({ searchParams }: { searchParams: { d?: string } }) {
  const { empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const hoje = hojeSP()
  const d = searchParams.d
  const dia = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < hoje && d >= somarDias(hoje, -DIAS_PARA_TRAS) ? d : hoje
  return <TelaHojeVendas v={await carregarVendasDia(empresa.id, dia)} hoje={hoje} />
}
