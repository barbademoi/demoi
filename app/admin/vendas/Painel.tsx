import Link from 'next/link'
import {
  CANAIS, NOME_CANAL, PERIODOS, LIMITE_LISTA, ehPeriodo, intervaloDoPeriodo, produtosVendidos,
  reais, reaisCurto, resumir, variacao, type Canal, type Periodo, type VendaCentral,
} from '@/lib/centralVendas/regras'
import GraficoVendas from './GraficoVendas'
import ListaVendas from './ListaVendas'
import RegistrarVenda from './RegistrarVenda'
import Produtos, { type ProdutoAvulso } from './Produtos'

export type Busca = { p?: string; de?: string; ate?: string; produto?: string; canal?: string }

function montarLink(base: Busca, troca: Partial<Busca>): string {
  const junto = { ...base, ...troca }
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(junto)) if (v) params.set(k, v)
  if (junto.p !== 'personalizado') { params.delete('de'); params.delete('ate') }
  const q = params.toString()
  return q ? `/admin/vendas?${q}` : '/admin/vendas'
}

/** No celular, uma linha que rola de lado; no computador, quebra. */
const LINHA_CHIPS = '-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0'

function Chip({ href, ativo, children }: { href: string; ativo: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
        ativo ? 'border-primary/60 bg-primary/10 text-text' : 'border-border text-text-muted hover:text-text'
      }`}
    >
      {children}
    </Link>
  )
}

function Delta({ atual, anterior, rotulo }: { atual: number; anterior: number | null | undefined; rotulo?: string }) {
  const pct = variacao(atual, anterior)
  if (pct === null) return rotulo ? <p className="mt-1 text-xs text-text-muted">sem vendas em {rotulo}</p> : null
  const sobe = pct >= 0
  return (
    <p className="mt-1 text-xs text-text-muted">
      <span className={sobe ? 'font-semibold text-emerald-400' : 'font-semibold text-red-400'}>
        {sobe ? '▲' : '▼'} {Math.abs(pct)}%
      </span>{' '}
      vs. {rotulo}
    </p>
  )
}

function Grupo({ titulo, linhas, total }: { titulo: string; linhas: { nome: string; vendas: number; totalCentavos: number }[]; total: number }) {
  return (
    <div className="card p-4">
      <h2 className="text-sm font-bold text-text">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">Nenhuma venda paga no período.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {linhas.map((l) => {
            const pct = total ? Math.round((l.totalCentavos / total) * 100) : 0
            return (
              <li key={l.nome}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-text">{l.nome}</span>
                  <span className="shrink-0 tabular-nums text-text">{reaisCurto(l.totalCentavos)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(pct, 1)}%` }} />
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-text-muted">
                    {l.vendas} {l.vendas === 1 ? 'venda' : 'vendas'} · {pct}%
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** A tela inteira, sem buscar nada: a página passa as vendas (e a prévia passa exemplos). */
export default function Painel({ todas, erro, listaAvulsos, searchParams, agora }: {
  todas: VendaCentral[]
  erro: string | null
  listaAvulsos: ProdutoAvulso[]
  searchParams?: Busca
  agora: Date
}) {
  const pedido = searchParams?.p
  const periodo: Periodo = ehPeriodo(pedido) ? pedido : '30d'
  const intervalo = intervaloDoPeriodo(periodo, agora, searchParams?.de, searchParams?.ate)
  const canal = CANAIS.includes(searchParams?.canal as Canal) ? (searchParams!.canal as Canal) : null

  const produtos = produtosVendidos(todas)
  const produto = searchParams?.produto && produtos.includes(searchParams.produto) ? searchParams.produto : null
  const r = resumir(todas, intervalo, { produto, canal }, agora)

  const base: Busca = {
    p: intervalo.periodo,
    de: intervalo.periodo === 'personalizado' ? intervalo.de ?? undefined : undefined,
    ate: intervalo.periodo === 'personalizado' ? intervalo.ate : undefined,
    produto: produto ?? undefined,
    canal: canal ?? undefined,
  }
  const rotuloAnterior = r.anterior && intervalo.anterior ? intervalo.anterior.rotulo : undefined
  const sugestoes = Array.from(new Set([...listaAvulsos.filter((p) => p.ativo).map((p) => p.nome), ...produtos]))

  return (
    <main className="bm-theme min-h-screen px-4 py-8 sm:py-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/dashboard" className="text-sm text-text-muted hover:text-text">← Voltar para o painel</Link>

        <div className="mb-6 mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Administração</p>
            <h1 className="mt-2 font-serif text-3xl text-text">Minhas vendas</h1>
            <p className="mt-2 text-sm leading-relaxed text-text-muted">
              Checkout próprio, Hotmart e o que você registra à mão, num lugar só. Horário de Brasília.
            </p>
          </div>
          <RegistrarVenda sugestoes={sugestoes} avulsos={listaAvulsos.filter((p) => p.ativo)} />
        </div>

        {/* Filtros */}
        <div className="card mb-5 space-y-3 p-4">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <span className="block shrink-0 text-xs font-semibold text-text-muted sm:w-16">Período</span>
            <div className={LINHA_CHIPS}>
              {PERIODOS.map((p) => (
                <Chip key={p.id} href={montarLink(base, { p: p.id })} ativo={intervalo.periodo === p.id}>{p.rotulo}</Chip>
              ))}
            </div>
          </div>
          <form action="/admin/vendas" method="get" className="flex flex-wrap items-center gap-2">
            <span className="w-full shrink-0 text-xs font-semibold text-text-muted sm:w-16">Datas</span>
            <input type="hidden" name="p" value="personalizado" />
            {produto && <input type="hidden" name="produto" value={produto} />}
            {canal && <input type="hidden" name="canal" value={canal} />}
            <label className="flex items-center gap-1.5 text-xs text-text-muted">
              de
              <input type="date" name="de" defaultValue={intervalo.de ?? ''} className="input h-8 w-[9.5rem] px-2 py-1 text-xs" />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-text-muted">
              até
              <input type="date" name="ate" defaultValue={intervalo.ate} className="input h-8 w-[9.5rem] px-2 py-1 text-xs" />
            </label>
            <button type="submit" className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${intervalo.periodo === 'personalizado' ? 'border-primary/60 bg-primary/10 text-text' : 'border-border text-text-muted hover:text-text'}`}>
              Ver
            </button>
          </form>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <span className="block shrink-0 text-xs font-semibold text-text-muted sm:w-16">Canal</span>
            <div className={LINHA_CHIPS}>
              <Chip href={montarLink(base, { canal: undefined })} ativo={!canal}>Todos</Chip>
              {CANAIS.map((c) => (
                <Chip key={c} href={montarLink(base, { canal: c })} ativo={canal === c}>{NOME_CANAL[c]}</Chip>
              ))}
            </div>
          </div>
          {produtos.length > 0 && (
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <span className="block shrink-0 text-xs font-semibold text-text-muted sm:w-16">Produto</span>
              <div className={LINHA_CHIPS}>
                <Chip href={montarLink(base, { produto: undefined })} ativo={!produto}>Todos</Chip>
                {produtos.map((p) => (
                  <Chip key={p} href={montarLink(base, { produto: p })} ativo={produto === p}>{p}</Chip>
                ))}
              </div>
            </div>
          )}
        </div>

        {erro ? (
          <div className="rounded-xl border border-red-400/30 bg-red-400/[0.08] p-4 text-sm text-red-200">{erro}</div>
        ) : (
          <>
            <p className="mb-3 text-sm text-text-muted">
              <span className="font-semibold text-text">{intervalo.rotulo}</span>
              {intervalo.periodo !== 'personalizado' && intervalo.de ? ` · ${intervalo.de.split('-').reverse().join('/')} a ${intervalo.ate.split('-').reverse().join('/')}` : ''}
              {produto ? ` · ${produto}` : ''}
              {canal ? ` · ${NOME_CANAL[canal]}` : ''}
            </p>

            {/* Números do período */}
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="card p-4">
                <p className="text-xs font-semibold text-text-muted">Faturamento</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-text">{reais(r.faturamentoCentavos)}</p>
                {r.anterior && <Delta atual={r.faturamentoCentavos} anterior={r.anterior.faturamentoCentavos} rotulo={rotuloAnterior} />}
              </div>
              <div className="card p-4">
                <p className="text-xs font-semibold text-text-muted">Vendas pagas</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-text">{r.vendas}</p>
                {r.anterior && <Delta atual={r.vendas} anterior={r.anterior.vendas} rotulo={rotuloAnterior} />}
              </div>
              <div className="card p-4">
                <p className="text-xs font-semibold text-text-muted">Ticket médio</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-text">{r.vendas ? reais(r.ticketCentavos) : '—'}</p>
                {r.liquidoCentavos !== null && (
                  <p className="mt-1 text-xs text-text-muted">Líquido: {reais(r.liquidoCentavos)}</p>
                )}
              </div>
              <div className="card p-4">
                <p className="text-xs font-semibold text-text-muted">Aguardando pagamento</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-text">{r.pendentes.vendas}</p>
                <p className="mt-1 text-xs text-text-muted">
                  {r.pendentes.vendas ? `${reaisCurto(r.pendentes.totalCentavos)} em pedidos abertos` : 'nenhum pedido aberto'}
                </p>
              </div>
            </div>
            {(r.reembolsos.vendas > 0 || r.testes > 0) && (
              <p className="-mt-2 mb-5 text-xs text-text-muted">
                {r.reembolsos.vendas > 0 && `${r.reembolsos.vendas} ${r.reembolsos.vendas === 1 ? 'reembolso' : 'reembolsos'} (${reaisCurto(r.reembolsos.totalCentavos)}) fora do faturamento.`}
                {r.reembolsos.vendas > 0 && r.testes > 0 && ' '}
                {r.testes > 0 && `${r.testes} ${r.testes === 1 ? 'compra' : 'compras'} de teste (cupom) fora das contas.`}
              </p>
            )}

            <GraficoVendas serie={r.serie} granularidade={r.granularidade} />

            <div className="mb-5 grid gap-3 md:grid-cols-2">
              <Grupo titulo="Por produto" linhas={r.porProduto} total={r.faturamentoCentavos} />
              <Grupo titulo="Por canal" linhas={r.porCanal} total={r.faturamentoCentavos} />
            </div>

            <ListaVendas vendas={r.lista} total={r.totalNaLista} limite={LIMITE_LISTA} />
          </>
        )}

        <Produtos produtos={listaAvulsos} />
      </div>
    </main>
  )
}
