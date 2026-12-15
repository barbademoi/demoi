import { exigirDono } from '@/lib/tarefix/dono'
import { anoMesDe, fimDoMes, hojeSP } from '@/lib/tarefix/datas'
import { mesesDisponiveis } from '@/lib/tarefix/mesDono'
import { carregarVendasMes } from '@/lib/tarefix/vendasPainel'
import { pontosSoCampanhaDaEmpresa } from '@/lib/bm2/turboServidor'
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
  const [v, pontos] = await Promise.all([
    carregarVendasMes(empresa.id, anoMes, ate),
    // marketing, cliente novo, assinatura: pontos da campanha que não são venda (só com o Turbo do 2.0)
    pontosSoCampanhaDaEmpresa(empresa.id, `${anoMes}-01`, ate).catch(() => null),
  ])
  return <TelaMesVendas v={v} hoje={hoje} anterior={meses[idx + 1]} proximo={idx > 0 ? meses[idx - 1] : undefined} pontos={pontos} />
}
