import { exigirDono } from '@/lib/tarefix/dono'
import { anoMesDe, fimDoMes, hojeSP } from '@/lib/tarefix/datas'
import { mesesDisponiveis } from '@/lib/tarefix/mesDono'
import { carregarVendasMes } from '@/lib/tarefix/vendasPainel'
import { TelaMesVendas } from './TelaMesVendas'
import { ExtrafixBloqueado } from '../Bloqueado'
import { extrafixLiberado, extrafixVencido } from '@/lib/tarefix/extrafix'

export const metadata = { title: 'EXTRAFIX · Mês' }
export const dynamic = 'force-dynamic'

export default async function VendasMesPage({ searchParams }: { searchParams: { m?: string } }) {
  const { empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const meses = mesesDisponiveis(empresa)
  const hoje = hojeSP()
  const anoMes = searchParams.m && meses.includes(searchParams.m) ? searchParams.m : anoMesDe(hoje)
  const idx = meses.indexOf(anoMes)
  const ate = fimDoMes(anoMes) < hoje ? fimDoMes(anoMes) : hoje
  return <TelaMesVendas v={await carregarVendasMes(empresa.id, anoMes, ate)} hoje={hoje} anterior={meses[idx + 1]} proximo={idx > 0 ? meses[idx - 1] : undefined} />
}
