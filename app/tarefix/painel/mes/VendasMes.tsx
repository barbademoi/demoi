import Link from 'next/link'
import type { ResumoVendaMes } from '@/lib/tarefix/planoVendasRegras'

/** Plano de vendas no cartão do colaborador da tela Mês. */
export function VendasMes({ vendas, colaboradorId, atual }: { vendas: ResumoVendaMes[]; colaboradorId: string; atual: boolean }) {
  const metas = vendas.filter((v) => v.tipo === 'mes')
  const doDia = vendas.filter((v) => v.tipo === 'dia')
  const batidas = metas.filter((v) => v.feitas >= v.meta).length
  const total = vendas.reduce((n, v) => n + v.feitas, 0)
  const bolso = Math.round(vendas.reduce((n, v) => n + v.valor, 0))
  return (
    <div className="mt-4 rounded-2xl border-2 border-[#D4A017]/60 bg-[#D4A017]/10 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-extrabold">
          💈 Vendas no mês
          {bolso > 0 && <span className="ml-2 text-sm font-black text-[#0E7A3B]">≈ {bolso.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} no bolso</span>}
        </h3>
        <span className="text-sm font-bold text-tf-suave">
          {total} venda{total === 1 ? '' : 's'}
          {metas.length > 0 && ` · ${batidas}/${metas.length} meta${metas.length > 1 ? 's' : ''} batida${batidas === 1 ? '' : 's'}`}
        </span>
      </div>
      {metas.length > 0 && (
        <ul className="mt-3 space-y-2.5">
          {metas.map((v) => {
            const bateu = v.feitas >= v.meta
            return (
              <li key={v.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-bold">{v.titulo}</span>
                  <span className={`shrink-0 font-bold ${bateu ? 'text-[#0E7A3B]' : 'text-tf-suave'}`}>
                    {v.feitas}/{v.meta}
                    {bateu ? ' 🏆' : !atual ? ' · não bateu' : ''}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-tf-borda">
                  <div className={`h-full rounded-full ${bateu ? 'bg-[#0E7A3B]' : 'bg-[#D4A017]'}`} style={{ width: `${Math.min(100, Math.round((v.feitas / v.meta) * 100))}%` }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {doDia.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-[#D4A017]/30 pt-3">
          {doDia.map((v) => (
            <li key={v.id} className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-bold">{v.titulo}</span>
              <span className="shrink-0 text-tf-suave">
                vendeu em <b className="text-tf-texto">{v.feitas}</b> de {v.meta} dia{v.meta === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/tarefix/painel/plano-vendas?c=${colaboradorId}`} className="mt-3 inline-block text-sm font-bold text-tf-marca-texto underline">
        Ver / editar plano de vendas
      </Link>
    </div>
  )
}
