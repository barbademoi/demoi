import { diaSP, reais, type VendaCentral } from '@/lib/centralVendas/regras'
import { resumirLucro, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import { BarraFiltros, RotuloPeriodo, lerBusca, type Busca } from '../filtros'
import { CartaoLucro, Titulo } from '../pecas'
import { FormTaxas, ListaCustos, NovoCusto } from './Formularios'
import { rotaFire } from '@/lib/centralVendas/rota'

/** A aba Lucro e custos: o lucro do período, os custos por categoria, lançar custo e as taxas. */
export default function CustosPagina({ todas, custos, taxas, erro, searchParams, agora }: {
  todas: VendaCentral[]
  custos: Custo[]
  taxas: Taxas
  erro: string | null
  searchParams?: Busca
  agora: Date
}) {
  const f = lerBusca({ p: searchParams?.p, de: searchParams?.de, ate: searchParams?.ate }, todas, agora, 'mes')
  const l = resumirLucro(todas, f.intervalo, {}, taxas, custos, agora)
  const c = l.custos!
  const hoje = diaSP(agora)
  return (
    <>
      <Titulo titulo="Lucro e custos">
        <RotuloPeriodo f={f} />
      </Titulo>
      <BarraFiltros caminho={rotaFire('/custos')} f={f} soPeriodo />
      {erro && <div className="mb-5 rounded-xl border border-fire-vermelho/30 bg-fire-vermelho/[0.08] p-4 text-sm text-red-200">{erro}</div>}

      <div className="mb-5 grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <CartaoLucro l={l} rotuloAnterior={f.intervalo.anterior?.rotulo} />
        <div className="fire-painel p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-bold text-fire-texto">Custos do período</h2>
            <span className="text-sm font-bold tabular-nums text-fire-texto">{reais(c.totalCentavos)}</span>
          </div>
          {c.itens.length === 0 ? (
            <p className="mt-3 text-sm text-fire-suave">Nenhum custo neste período.</p>
          ) : (
            <>
              <ul className="mt-3 space-y-3">
                {c.porCategoria.map((g) => {
                  const pct = c.totalCentavos ? Math.round((g.totalCentavos / c.totalCentavos) * 100) : 0
                  return (
                    <li key={g.categoria}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-fire-texto">{g.rotulo}</span>
                        <span className="tabular-nums text-fire-texto">{reais(g.totalCentavos)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fire-texto/[0.06]">
                          <div className="h-full rounded-full bg-[rgb(var(--fire-barra-neutra))]" style={{ width: `${Math.max(pct, 1)}%` }} />
                        </div>
                        <span className="w-9 shrink-0 text-right text-xs tabular-nums text-fire-suave">{pct}%</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <ul className="mt-4 divide-y divide-fire-borda/70 border-t border-fire-borda/70">
                {c.itens.slice(0, 12).map((i) => (
                  <li key={i.custo.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 truncate text-fire-suave">{i.custo.descricao}{i.vezes > 1 ? ` · ${i.vezes}×` : ''}</span>
                    <span className="shrink-0 tabular-nums text-fire-texto">{reais(i.totalCentavos)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="mt-4 rounded-xl border border-dashed border-fire-borda p-3 text-xs leading-relaxed text-fire-suave">
            <span className="font-semibold text-fire-texto">Em breve:</span> o gasto do Gerenciador de Anúncios da Meta entra aqui sozinho, todo dia, como Tráfego e anúncios.
          </p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          <NovoCusto hoje={hoje} />
          <FormTaxas taxas={taxas} />
        </div>
        <ListaCustos custos={custos} hoje={hoje} />
      </div>
    </>
  )
}
