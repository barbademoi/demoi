import { exigirDono } from '@/lib/tarefix/dono'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { carregarVendasDia } from '@/lib/tarefix/vendasPainel'
import { DIAS_PARA_TRAS, TelaHojeVendas } from './TelaHojeVendas'

export const metadata = { title: 'Vendas · Hoje' }
export const dynamic = 'force-dynamic'

export default async function VendasHoje({ searchParams }: { searchParams: { d?: string } }) {
  const { empresa } = await exigirDono()
  const hoje = hojeSP()
  const d = searchParams.d
  const dia = d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < hoje && d >= somarDias(hoje, -DIAS_PARA_TRAS) ? d : hoje
  return <TelaHojeVendas v={await carregarVendasDia(empresa.id, dia)} hoje={hoje} />
}
