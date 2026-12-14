import Link from 'next/link'
import { exigirBaseBarbeiro } from '../base'
import { planoDoVendedor, vendedorDoLink } from '@/lib/bm2/vendasBarbeiro'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'
import VendasB2 from './VendasB2'
import '@/app/tarefix/tarefix.css'

/** Vender com um toque no link do barbeiro (Turbo de Vendas no 2.0). */
export default async function PaginaVendasB2({ params }: { params: { codigo: string } }) {
  const { base } = await exigirBaseBarbeiro(params.codigo)
  const a = await vendedorDoLink(params.codigo)
  const plano = a.ok ? await planoDoVendedor(a.v) : null
  if (!a.ok || !plano) {
    return (
      <main className="px-4 pb-10 pt-[max(20px,env(safe-area-inset-top))]">
        <h1 className="b2-titulo text-[24px] font-bold">{NOME_TURBO}</h1>
        <div className="b2-cartao mt-4 p-5">
          <p className="text-[15px] font-semibold">{a.ok ? 'Seu plano de vendas ainda não foi montado.' : a.erro}</p>
          <p className="mt-2 text-[14px] text-b2-suave">Quando o dono ligar, aqui você toca “vendi” a cada extra ou produto e os pontos entram sozinhos na campanha.</p>
          <Link href={`/b2/${encodeURIComponent(base.eu.codigo)}`} className="mt-4 inline-block text-[14px] text-b2-suave underline underline-offset-4">Voltar para o início</Link>
        </div>
      </main>
    )
  }
  return <VendasB2 codigo={base.eu.codigo} plano={plano} />
}
