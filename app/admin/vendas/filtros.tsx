import Link from 'next/link'
import {
  CANAIS, NOME_CANAL, PERIODOS, ehPeriodo, intervaloDoPeriodo, produtosVendidos,
  type Canal, type Intervalo, type Periodo, type VendaCentral,
} from '@/lib/centralVendas/regras'

/**
 * Os filtros da Central (período, canal, produto), lidos do endereço. A Visão
 * geral, a lista de Vendas e Lucro e custos usam os mesmos: trocar de aba
 * mantém o período.
 */

export type Busca = { p?: string; de?: string; ate?: string; produto?: string; canal?: string; status?: string }

export interface FiltrosLidos {
  intervalo: Intervalo
  canal: Canal | null
  produto: string | null
  produtos: string[]
  base: Busca
}

export function lerBusca(searchParams: Busca | undefined, todas: VendaCentral[], agora: Date, periodoPadrao: Periodo = '30d'): FiltrosLidos {
  const pedido = searchParams?.p
  const periodo: Periodo = ehPeriodo(pedido) ? pedido : periodoPadrao
  const intervalo = intervaloDoPeriodo(periodo, agora, searchParams?.de, searchParams?.ate)
  const canal = CANAIS.includes(searchParams?.canal as Canal) ? (searchParams!.canal as Canal) : null
  const produtos = produtosVendidos(todas)
  const produto = searchParams?.produto && produtos.includes(searchParams.produto) ? searchParams.produto : null
  const base: Busca = {
    p: intervalo.periodo,
    de: intervalo.periodo === 'personalizado' ? intervalo.de ?? undefined : undefined,
    ate: intervalo.periodo === 'personalizado' ? intervalo.ate : undefined,
    produto: produto ?? undefined,
    canal: canal ?? undefined,
  }
  return { intervalo, canal, produto, produtos, base }
}

export function montarLink(caminho: string, base: Busca, troca: Partial<Busca> = {}): string {
  const junto = { ...base, ...troca }
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(junto)) if (v) params.set(k, v)
  if (junto.p !== 'personalizado') { params.delete('de'); params.delete('ate') }
  const q = params.toString()
  return q ? `${caminho}?${q}` : caminho
}

/** No celular, uma linha que rola de lado; no computador, quebra. */
const LINHA = '-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0'

export function Chip({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold transition ${
        ativo
          ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto shadow-[0_0_14px_-4px_rgb(var(--fire-marca)/0.7)]'
          : 'border-fire-borda bg-fire-painel/60 text-fire-suave hover:border-fire-suave/30 hover:text-fire-texto'
      }`}
    >
      {children}
    </Link>
  )
}

function Linha({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
      <span className="block shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave sm:w-16">{rotulo}</span>
      {children}
    </div>
  )
}

export function BarraFiltros({ caminho, f, soPeriodo = false, extra }: { caminho: string; f: FiltrosLidos; soPeriodo?: boolean; extra?: Partial<Busca> }) {
  const { intervalo, canal, produto, produtos, base } = f
  const b = { ...base, ...extra }
  return (
    <div className="fire-painel mb-5 space-y-3 p-4">
      <Linha rotulo="Período">
        <div className={LINHA}>
          {PERIODOS.map((p) => (
            <Chip key={p.id} href={montarLink(caminho, b, { p: p.id })} ativo={intervalo.periodo === p.id}>{p.rotulo}</Chip>
          ))}
        </div>
      </Linha>
      <form action={caminho} method="get" className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className="w-full shrink-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave sm:w-16">Datas</span>
        <input type="hidden" name="p" value="personalizado" />
        {!soPeriodo && produto && <input type="hidden" name="produto" value={produto} />}
        {!soPeriodo && canal && <input type="hidden" name="canal" value={canal} />}
        {extra?.status && <input type="hidden" name="status" value={extra.status} />}
        <label className="flex items-center gap-1.5 text-xs text-fire-suave">
          de
          <input type="date" name="de" defaultValue={intervalo.de ?? ''} className="input h-8 w-[9.5rem] px-2 py-1 text-xs" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-fire-suave">
          até
          <input type="date" name="ate" defaultValue={intervalo.ate} className="input h-8 w-[9.5rem] px-2 py-1 text-xs" />
        </label>
        <button type="submit" className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${intervalo.periodo === 'personalizado' ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto' : 'border-fire-borda text-fire-suave hover:text-fire-texto'}`}>
          Ver
        </button>
      </form>
      {!soPeriodo && (
        <Linha rotulo="Canal">
          <div className={LINHA}>
            <Chip href={montarLink(caminho, b, { canal: undefined })} ativo={!canal}>Todos</Chip>
            {CANAIS.map((c) => (
              <Chip key={c} href={montarLink(caminho, b, { canal: c })} ativo={canal === c}>{NOME_CANAL[c]}</Chip>
            ))}
          </div>
        </Linha>
      )}
      {!soPeriodo && produtos.length > 0 && (
        <Linha rotulo="Produto">
          <div className={LINHA}>
            <Chip href={montarLink(caminho, b, { produto: undefined })} ativo={!produto}>Todos</Chip>
            {produtos.map((p) => (
              <Chip key={p} href={montarLink(caminho, b, { produto: p })} ativo={produto === p}>{p}</Chip>
            ))}
          </div>
        </Linha>
      )}
    </div>
  )
}

/** "30 dias · 08/11 a 07/12 · Tarefix" */
export function RotuloPeriodo({ f }: { f: FiltrosLidos }) {
  const { intervalo, produto, canal } = f
  return (
    <p className="text-sm text-fire-suave">
      <span className="font-semibold text-fire-texto">{intervalo.rotulo}</span>
      {intervalo.periodo !== 'personalizado' && intervalo.de ? ` · ${intervalo.de.split('-').reverse().join('/')} a ${intervalo.ate.split('-').reverse().join('/')}` : ''}
      {produto ? ` · ${produto}` : ''}
      {canal ? ` · ${NOME_CANAL[canal]}` : ''}
    </p>
  )
}
