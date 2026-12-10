import Link from 'next/link'
import { NOME_CANAL, haQuanto, reais, reaisCurto, variacao, type LinhaGrupo, type VendaCentral } from '@/lib/centralVendas/regras'
import type { Lucro } from '@/lib/centralVendas/lucro'
import { rotaFire } from '@/lib/centralVendas/rota'

/** Peças da Central (sem estado): título, cartões, cascata do lucro, grupos e o ao vivo. */

export function Titulo({ titulo, children, acao }: { titulo: string; children?: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-fire-texto sm:text-3xl">{titulo}</h1>
        {children && <div className="mt-1.5">{children}</div>}
      </div>
      {acao}
    </div>
  )
}

export function Rotulo({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">{children}</p>
}

export function Delta({ atual, anterior, rotulo, emReais = false }: { atual: number; anterior: number | null | undefined; rotulo?: string; emReais?: boolean }) {
  if (anterior === null || anterior === undefined) return null
  // lucro: com base zero ou negativa a % não diz nada, então vai a diferença em R$
  if (emReais && anterior <= 0) {
    const dif = atual - anterior
    if (dif === 0) return <p className="mt-1 text-xs text-fire-suave">igual a {rotulo}</p>
    return (
      <p className="mt-1 text-xs text-fire-suave">
        <span className={`font-semibold ${dif > 0 ? 'text-fire-verde' : 'text-fire-vermelho'}`}>{dif > 0 ? '▲' : '▼'} {reaisCurto(Math.abs(dif))}</span> vs. {rotulo}
      </p>
    )
  }
  const pct = variacao(atual, anterior)
  if (pct === null) return rotulo ? <p className="mt-1 text-xs text-fire-suave">nada em {rotulo}</p> : null
  const sobe = pct >= 0
  return (
    <p className="mt-1 text-xs text-fire-suave">
      <span className={`font-semibold ${sobe ? 'text-fire-verde' : 'text-fire-vermelho'}`}>{sobe ? '▲' : '▼'} {Math.abs(pct)}%</span> vs. {rotulo}
    </p>
  )
}

export function Cartao({ rotulo, valor, children, href, rodape }: { rotulo: string; valor: React.ReactNode; children?: React.ReactNode; href?: string; rodape?: React.ReactNode }) {
  const corpo = (
    <>
      <Rotulo>{rotulo}</Rotulo>
      <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-fire-texto">{valor}</p>
      {children}
      {rodape && <div className="mt-auto pt-4">{rodape}</div>}
    </>
  )
  return href ? (
    <Link href={href} className="fire-painel flex flex-col p-4 transition hover:border-fire-marca/40">{corpo}</Link>
  ) : (
    <div className="fire-painel flex flex-col p-4">{corpo}</div>
  )
}

/** Minilinha da tendência do período (uma série, sem eixo): o desenho do cartão. */
export function Minilinha({ valores, rotulo }: { valores: number[]; rotulo: string }) {
  if (valores.length < 2) return null
  const max = Math.max(...valores, 1)
  const pts = valores.map((v, i) => `${((i / (valores.length - 1)) * 100).toFixed(2)},${(26 - (v / max) * 24).toFixed(2)}`)
  const id = `ml-${rotulo.replace(/\W/g, '')}`
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="h-10 w-full" role="img" aria-label={rotulo}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'rgb(var(--fire-marca))' }} stopOpacity="0.28" />
          <stop offset="1" style={{ stopColor: 'rgb(var(--fire-marca))' }} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,28 ${pts.join(' ')} 100,28`} fill={`url(#${id})`} />
      <polyline points={pts.join(' ')} fill="none" style={{ stroke: 'rgb(var(--fire-marca-texto))' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

function LinhaCascata({ sinal, nome, centavos, total, cor, forte = false }: { sinal: string; nome: string; centavos: number; total: number; cor: string; forte?: boolean }) {
  const pct = total > 0 ? Math.min(100, Math.round((Math.abs(centavos) / total) * 100)) : 0
  return (
    <li>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className={forte ? 'font-semibold text-fire-texto' : 'text-fire-suave'}>
          <span className="inline-block w-4 text-fire-suave">{sinal}</span>{nome}
        </span>
        <span className={`shrink-0 tabular-nums ${forte ? 'font-bold text-fire-texto' : 'text-fire-texto'}`}>{reais(centavos)}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fire-texto/[0.06]">
        <div className={`h-full rounded-full ${cor}`} style={{ width: `${centavos === 0 ? 0 : Math.max(pct, 1.5)}%` }} />
      </div>
    </li>
  )
}

/** Do faturamento ao lucro: bruto − taxas − custos = lucro. */
export function Cascata({ l }: { l: Lucro }) {
  return (
    <ul className="space-y-3" aria-label="Do faturamento bruto ao lucro líquido">
      <LinhaCascata sinal="" nome="Faturamento bruto" centavos={l.brutoCentavos} total={l.brutoCentavos} cor="bg-gradient-to-r from-fire-marca-forte to-fire-marca-clara" />
      <LinhaCascata sinal="−" nome="Taxas de pagamento" centavos={l.taxasCentavos} total={l.brutoCentavos} cor="bg-[rgb(var(--fire-barra-neutra))]" />
      {l.custos && <LinhaCascata sinal="−" nome="Custos lançados" centavos={l.custos.totalCentavos} total={l.brutoCentavos} cor="bg-[rgb(var(--fire-barra-neutra))]" />}
      <LinhaCascata
        sinal="="
        nome={l.lucroCentavos < 0 ? 'Prejuízo' : 'Lucro líquido'}
        centavos={l.lucroCentavos}
        total={l.brutoCentavos}
        cor={l.lucroCentavos < 0 ? 'bg-fire-vermelho' : 'bg-gradient-to-r from-emerald-500 to-fire-verde'}
        forte
      />
    </ul>
  )
}

/** O cartão grande do lucro (Visão geral e Lucro e custos). */
export function CartaoLucro({ l, rotuloAnterior, className = '' }: { l: Lucro; rotuloAnterior?: string; className?: string }) {
  const prejuizo = l.lucroCentavos < 0
  return (
    <div className={`fire-painel ${prejuizo ? 'fire-painel-prejuizo' : 'fire-painel-lucro'} flex flex-col p-5 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <Rotulo>{prejuizo ? 'Prejuízo no período' : 'Lucro líquido'}</Rotulo>
        {l.margemPct !== null && (
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${prejuizo ? 'border-fire-vermelho/40 text-fire-vermelho' : 'border-fire-verde/40 text-fire-verde'}`}>
            margem {l.margemPct}%
          </span>
        )}
      </div>
      <p className={`mt-2 text-4xl font-bold tabular-nums tracking-tight sm:text-5xl ${prejuizo ? 'text-fire-vermelho' : 'text-fire-verde'}`}>
        {reais(l.lucroCentavos)}
      </p>
      {l.anterior && <Delta atual={l.lucroCentavos} anterior={l.anterior.lucroCentavos} rotulo={rotuloAnterior} emReais />}
      <div className="mt-5 flex-1">
        <Cascata l={l} />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-fire-suave">
        {l.custos
          ? <>Taxas: Hotmart pelo líquido de cada venda, checkout pela sua tabela. <Link href={rotaFire('/custos')} className="font-semibold text-fire-texto underline decoration-fire-marca/60 underline-offset-2 hover:decoration-fire-marca">Lançar custo ou ajustar taxas</Link></>
          : 'Com filtro de produto ou canal, o lucro é o das vendas filtradas menos as taxas (custos não são de um produto só).'}
      </p>
    </div>
  )
}

export function Grupo({ titulo, linhas, total }: { titulo: string; linhas: LinhaGrupo[]; total: number }) {
  return (
    <div className="fire-painel p-4">
      <h2 className="text-sm font-bold text-fire-texto">{titulo}</h2>
      {linhas.length === 0 ? (
        <p className="mt-3 text-sm text-fire-suave">Nenhuma venda paga no período.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {linhas.slice(0, 8).map((l) => {
            const pct = total ? Math.round((l.totalCentavos / total) * 100) : 0
            return (
              <li key={l.nome}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-fire-texto">{l.nome}</span>
                  <span className="shrink-0 tabular-nums text-fire-texto">{reaisCurto(l.totalCentavos)}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fire-texto/[0.06]">
                    <div className="h-full rounded-full bg-gradient-to-r from-fire-marca-forte to-fire-marca" style={{ width: `${Math.max(pct, 1)}%` }} />
                  </div>
                  <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-fire-suave">
                    {l.vendas} {l.vendas === 1 ? 'venda' : 'vendas'} · {pct}%
                  </span>
                </div>
              </li>
            )
          })}
          {linhas.length > 8 && <li className="text-xs text-fire-suave">+ {linhas.length - 8} outros</li>}
        </ul>
      )}
    </div>
  )
}

export function AoVivo({ vendas, agora }: { vendas: VendaCentral[]; agora: Date }) {
  return (
    <div className="fire-painel p-4">
      <div className="flex items-center gap-2">
        <span className="fire-ao-vivo h-2 w-2 rounded-full bg-fire-verde" aria-hidden />
        <h2 className="text-sm font-bold text-fire-texto">Ao vivo</h2>
        <span className="ml-auto text-[11px] text-fire-suave">últimas vendas · atualiza sozinho</span>
      </div>
      {vendas.length === 0 ? (
        <p className="mt-3 text-sm text-fire-suave">Nenhuma venda paga ainda.</p>
      ) : (
        <ul className="mt-3 divide-y divide-fire-borda/70">
          {vendas.map((v) => (
            <li key={v.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-fire-texto">{v.produto}</p>
                <p className="truncate text-xs text-fire-suave">{v.cliente || 'Sem nome'} · {NOME_CANAL[v.canal]}{v.forma ? ` · ${v.forma}` : ''}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-sm font-bold tabular-nums text-fire-verde">{reaisCurto(v.valorCentavos)}</p>
                <p className="text-[11px] tabular-nums text-fire-suave">{haQuanto(v.data, agora)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
