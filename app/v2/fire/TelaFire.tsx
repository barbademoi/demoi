import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import AneisTriplos from '@/components/bm2/AneisTriplos'
import CartoesKpi, { type Kpi } from '@/components/bm2/CartoesKpi'
import GraficoMes from '@/components/bm2/GraficoMes'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import { reais, reaisCurto } from '@/lib/bm2/formato'
import { PERIODOS_FIRE, type TelaFireDados } from '@/lib/bm2/fire'
import BarrasPeriodo from './BarrasPeriodo'
import MetaFire from './MetaFire'
import Pendencias, { type AbertoFire, type DepoimentoFire, type ExtrafixPendente } from './Pendencias'

const CENTRAL: { href: string; rotulo: string; icone: NomeIcone }[] = [
  { href: '/admin/vendas/lista', rotulo: 'Vendas', icone: 'grafico' },
  { href: '/admin/vendas/pagamentos', rotulo: 'Pagamentos', icone: 'ok' },
  { href: '/admin/vendas/acessos', rotulo: 'Acessos', icone: 'equipe' },
  { href: '/admin/vendas/depoimentos', rotulo: 'Depoimentos', icone: 'estrela' },
  { href: '/admin/vendas/links', rotulo: 'Links', icone: 'link' },
  { href: '/admin/vendas/custos', rotulo: 'Lucro e custos', icone: 'metas' },
  { href: '/admin/vendas/produtos', rotulo: 'Produtos', icone: 'loja' },
  { href: '/admin/vendas/ferramentas', rotulo: 'Ferramentas', icone: 'ajustes' },
]

function Delta({ v, rotulo }: { v: number | null; rotulo?: string | null }) {
  if (v == null) return null
  const subiu = v >= 0
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${subiu ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
      <Icone nome={subiu ? 'subiu' : 'desceu'} tamanho={16} />
      {subiu ? '+' : ''}{v}%{rotulo ? <span className="font-normal text-b2-suave"> vs {rotulo}</span> : null}
    </span>
  )
}

/**
 * DEMÔI FIRE no 2.0 (/v2/fire): vendas, lucro e pendências no visual premium.
 * Só apresenta: a página (ou a prévia) passa tudo pronto.
 */
export default function TelaFire({
  dados,
  erro,
  extrafix,
  abertos,
  totalAbertos,
  depoimentos,
  totalDepoimentos,
  quandoAoVivo,
}: {
  dados: TelaFireDados | null
  erro: string | null
  extrafix: ExtrafixPendente[]
  abertos: AbertoFire[]
  totalAbertos: number
  depoimentos: DepoimentoFire[]
  totalDepoimentos: number
  /** "há 5 min" de cada venda ao vivo, pela id (calculado no servidor) */
  quandoAoVivo: Record<string, string>
}) {
  const cabecalho = (
    <Cabecalho
      titulo="Demôi Fire"
      subtitulo="Vendas, lucro e o que fazer agora"
      direita={
        <Link href="/admin/vendas" aria-label="Abrir a Central completa" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-sup2 text-b2-ouro-texto ring-1 ring-b2-borda">
          <Icone nome="fogo" />
        </Link>
      }
    />
  )

  if (!dados) {
    return (
      <main className="b2-entra">
        {cabecalho}
        <div className="px-4">
          <p role="alert" className="b2-cartao p-4 text-[14px] text-b2-alerta-texto">{erro ?? 'Não consegui ler as vendas.'}</p>
        </div>
      </main>
    )
  }

  const { mes, aneis, periodo: p, aoVivo } = dados
  const kpis: Kpi[] = [
    {
      id: 'f-lucro',
      rotulo: 'Lucro líquido',
      valor: reais(p.lucro),
      detalhe: p.margemPct == null ? 'sem vendas' : `margem de ${p.margemPct}%`,
    },
    {
      id: 'f-bruto',
      rotulo: 'Faturamento bruto',
      valor: reais(p.faturamento),
      detalhe: p.deltaFaturamento != null ? `${p.deltaFaturamento >= 0 ? '+' : ''}${p.deltaFaturamento}% vs ${p.rotuloAnterior}` : `taxas ${reaisCurto(p.taxas)}`,
      serie: p.serie.length > 1 ? p.serie.map((s) => s.valor) : undefined,
    },
    {
      id: 'f-vendas',
      rotulo: 'Vendas pagas',
      valor: String(p.vendas),
      detalhe: p.vendas ? `ticket médio ${reais(p.ticket)}` : 'nenhuma ainda',
      serie: p.serie.length > 1 ? p.serie.map((s) => s.vendas) : undefined,
    },
    {
      id: 'f-pendentes',
      rotulo: 'Aguardando pagamento',
      valor: String(p.pendentes.vendas),
      detalhe: p.pendentes.vendas ? `${reaisCurto(p.pendentes.total)} em pedidos abertos` : 'nenhum pedido aberto',
    },
  ]

  return (
    <main className="b2-entra">
      {cabecalho}

      <div className="flex flex-col gap-4 px-4 b2-duas">
        <div className="contents lg:block lg:space-y-4">
          {/* ── O mês ── */}
          <section className="order-1 lg:order-none b2-cartao b2-brilho overflow-hidden p-5" aria-labelledby="t-fire-mes">
            <h2 id="t-fire-mes" className="text-[13px] font-semibold text-b2-suave">Faturamento de {mes.nome}</h2>
            <p className="b2-num b2-metal mt-1 text-[40px] font-extrabold leading-none">{reais(mes.faturamento)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <Delta v={mes.delta} rotulo="o mesmo ponto do mês passado" />
              {mes.hoje > 0 && <span className="text-b2-suave">+{reais(mes.hoje)} hoje</span>}
              <span className="text-b2-suave">{mes.vendas} {mes.vendas === 1 ? 'venda' : 'vendas'}</span>
            </div>

            <div className="mt-5">
              <AneisTriplos id="fire-aneis" aneis={aneis} tamanho={136} />
            </div>

            {mes.alvo ? (
              <div className="mt-4">
                <div className="h-2.5 overflow-hidden rounded-full bg-b2-sup3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((mes.faturamento / mes.alvo) * 100))} aria-label={mes.alvoTipo === 'meta' ? 'Meta do mês' : 'Mês passado'}>
                  <div className="b2-enche-x h-full rounded-full" style={{ width: `${Math.min(100, (mes.faturamento / mes.alvo) * 100)}%` }} />
                </div>
                <div className="mt-1.5 flex justify-between text-[12px] text-b2-fraco">
                  <span>R$ 0</span>
                  <span>{mes.alvoTipo === 'meta' ? 'Meta' : 'Mês passado'} {reais(mes.alvo)}</span>
                </div>
                <p className="mt-3 text-[14px]">
                  {mes.falta > 0 ? (
                    <>
                      Faltam <strong className="b2-num">{reais(mes.falta)}</strong>: <strong className="b2-num text-b2-ouro-texto">{reais(mes.porDia)} por dia</strong> nos {mes.diasRestantes} {mes.diasRestantes === 1 ? 'dia que resta' : 'dias que restam'}.
                    </>
                  ) : (
                    <strong className="text-b2-bom-texto">{mes.alvoTipo === 'meta' ? 'Meta do mês batida!' : 'Já passou o mês passado inteiro!'}</strong>
                  )}
                </p>
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-b2-suave">Defina uma meta para ver quanto falta por dia.</p>
            )}
            <div className="mt-4">
              <MetaFire meta={mes.meta} sugestao={mes.alvoTipo === 'mes-passado' ? mes.alvo : null} />
            </div>
          </section>

          {/* ── Pendências ── */}
          <div className="order-2 lg:order-none">
            <Pendencias extrafix={extrafix} abertos={abertos} totalAbertos={totalAbertos} depoimentos={depoimentos} totalDepoimentos={totalDepoimentos} />
          </div>
          {/* ── Gráfico do mês ── */}
          {mes.dias.length > 1 && mes.curva.length > 0 && (
            <section className="order-4 lg:order-none b2-cartao p-4" aria-labelledby="t-fire-graf">
              <h2 id="t-fire-graf" className="b2-titulo mb-3 text-[17px] font-bold">Como o mês está andando</h2>
              <GraficoMes
                dias={mes.dias}
                curva={mes.curva}
                reta={mes.reta}
                rotuloReta={mes.alvoTipo === 'mes-passado' ? 'Ritmo do mês passado' : 'Ritmo da meta'}
                titulo="Faturamento acumulado"
              />
              {mes.previsao != null && (
                <p className="mt-2 text-[13px] text-b2-suave">No ritmo de agora, o mês fecha perto de <strong className="b2-num text-b2-texto">{reaisCurto(mes.previsao)}</strong>.</p>
              )}
            </section>
          )}

        </div>

        <div className="contents lg:block lg:space-y-4">
          {/* ── Período ── */}
          <nav aria-label="Período" className="order-3 lg:order-none -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-3 lg:gap-2 lg:overflow-visible lg:px-0 lg:pb-0">
            {PERIODOS_FIRE.map((x) => {
              const on = x.id === p.id
              return (
                <Link
                  key={x.id}
                  href={x.id === 'mes' ? '/v2/fire' : `/v2/fire?p=${x.id}`}
                  scroll={false}
                  aria-current={on ? 'page' : undefined}
                  className={`flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold ring-1 transition-colors ${
                    on ? 'b2-metal-fundo text-b2-sobre-ouro ring-transparent' : 'bg-b2-sup2 text-b2-suave ring-b2-borda hover:text-b2-texto'
                  }`}
                >
                  {x.rotulo}
                </Link>
              )
            })}
          </nav>

          <div className="order-3 lg:order-none">
            <CartoesKpi itens={kpis} />
          </div>

          <section className="order-5 lg:order-none b2-cartao p-4" aria-labelledby="t-fire-barras">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="t-fire-barras" className="b2-titulo text-[17px] font-bold">Faturamento por {p.granularidade === 'dia' ? 'dia' : 'mês'}</h2>
              <span className="text-[12px] text-b2-suave">{p.rotulo}</span>
            </div>
            <BarrasPeriodo serie={p.serie} granularidade={p.granularidade} />
            {(p.reembolsos.vendas > 0) && (
              <p className="mt-2 text-[12px] text-b2-fraco">{p.reembolsos.vendas} {p.reembolsos.vendas === 1 ? 'reembolso' : 'reembolsos'} ({reaisCurto(p.reembolsos.total)}) fora do faturamento.</p>
            )}
          </section>

          {p.porProduto.length > 0 && (
            <section className="order-6 lg:order-none b2-cartao p-4" aria-labelledby="t-fire-prod">
              <h2 id="t-fire-prod" className="b2-titulo mb-3 text-[17px] font-bold">Por produto</h2>
              <ul className="space-y-3">
                {p.porProduto.map((g, i) => (
                  <li key={g.nome}>
                    <div className="flex items-baseline justify-between gap-3 text-[14px]">
                      <span className="min-w-0 truncate font-medium"><span className="b2-num mr-2 text-b2-fraco">{i + 1}</span>{g.nome}</span>
                      <span className="b2-num shrink-0 font-semibold">{reais(g.valor)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-b2-sup3"><div className="b2-enche-x h-full rounded-full" style={{ width: `${Math.max(2, g.pct * 100)}%` }} /></div>
                      <span className="b2-num w-24 shrink-0 text-right text-[12px] text-b2-suave">{g.vendas} {g.vendas === 1 ? 'venda' : 'vendas'} · {Math.round(g.pct * 100)}%</span>
                    </div>
                  </li>
                ))}
              </ul>
              {p.porCanal.length > 1 && (
                <p className="mt-4 border-t border-b2-borda pt-3 text-[12px] text-b2-suave">
                  {p.porCanal.map((c) => `${c.nome} ${Math.round(c.pct * 100)}%`).join(' · ')}
                </p>
              )}
            </section>
          )}

          {aoVivo.length > 0 && (
            <section className="order-7 lg:order-none b2-cartao overflow-hidden" aria-labelledby="t-fire-vivo">
              <h2 id="t-fire-vivo" className="b2-titulo flex items-center gap-2 px-4 pb-1 pt-4 text-[17px] font-bold">
                <span className="relative flex h-2.5 w-2.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-b2-bom opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-b2-bom" />
                </span>
                Últimas vendas
              </h2>
              <ul className="divide-y divide-b2-borda">
                {aoVivo.map((v) => (
                  <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{v.produto}</span>
                      <span className="block truncate text-[12px] text-b2-suave">{v.cliente} · {v.canal}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="b2-num block text-[15px] font-bold text-b2-ouro-texto">{reais(v.valor)}</span>
                      <span className="block text-[11px] text-b2-fraco">{quandoAoVivo[v.id] ?? ''}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="order-8 lg:order-none b2-cartao p-4" aria-labelledby="t-fire-central">
            <h2 id="t-fire-central" className="b2-titulo text-[17px] font-bold">Central completa</h2>
            <p className="mb-3 text-[12px] text-b2-suave">Abre no Demôi Fire, com o mesmo login.</p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CENTRAL.map((c) => (
                <li key={c.href}>
                  <Link href={c.href} className="flex min-h-[52px] items-center gap-2 rounded-xl bg-b2-sup2 px-3 text-[13px] font-semibold ring-1 ring-b2-borda hover:text-b2-ouro-texto">
                    <Icone nome={c.icone} tamanho={18} className="shrink-0 text-b2-ouro-texto" />
                    <span className="min-w-0 truncate">{c.rotulo}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  )
}
