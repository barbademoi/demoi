import { linkCurto, rotuloDestino, type LinhaLink, type PaginaVenda, type ResumoLinks } from '@/lib/centralVendas/links'
import { reais, type VendaCentral } from '@/lib/centralVendas/regras'
import { BarraFiltros, RotuloPeriodo, lerBusca, type Busca } from '../filtros'
import { Cartao, Delta, Minilinha, Titulo } from '../pecas'
import AcoesLink from './AcoesLink'
import { BotaoCopiar, NovoLink } from './FormLink'
import GraficoCliques from './GraficoCliques'
import PaginasVenda from './PaginasVenda'
import { rotaFire } from '@/lib/centralVendas/rota'

const n = (v: number) => v.toLocaleString('pt-BR')
const pct = (v: number | null) => (v === null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)

function Numero({ rotulo, valor, verde = false }: { rotulo: string; valor: string; verde?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-fire-suave">{rotulo}</p>
      <p className={`mt-0.5 truncate text-sm font-bold tabular-nums ${verde ? 'text-fire-verde' : 'text-fire-texto'}`}>{valor}</p>
    </div>
  )
}

function Linha({ l }: { l: LinhaLink }) {
  const { link } = l
  return (
    <li className="fire-painel p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-bold text-fire-texto">{link.nome}</h3>
            {link.canal && <span className="rounded-full border border-fire-borda px-2 py-0.5 text-[11px] font-semibold text-fire-suave">{link.canal}</span>}
            {!link.ativo && <span className="rounded-full border border-fire-borda px-2 py-0.5 text-[11px] font-semibold text-fire-suave">arquivado</span>}
          </div>
          <p className="mt-0.5 truncate text-xs text-fire-suave" title={link.destino}>→ {rotuloDestino(link.destino)}</p>
        </div>
        <AcoesLink link={link} />
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-xl border border-fire-borda bg-fire-fundo px-3 py-2">
        <span className="min-w-0 flex-1 break-all font-mono text-xs font-semibold text-fire-texto sm:truncate sm:break-normal sm:text-[13px]">{linkCurto(link.codigo)}</span>
        <BotaoCopiar texto={linkCurto(link.codigo, true)} />
      </div>

      <div className="mt-3 grid grid-cols-[1fr_auto] items-end gap-4">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          <Numero rotulo="Cliques" valor={n(l.cliques)} />
          <Numero rotulo="Pessoas" valor={n(l.visitantes)} />
          <Numero rotulo="Vendas" valor={n(l.vendas)} />
          <Numero rotulo="Faturou" valor={l.centavos ? reais(l.centavos) : '—'} verde={l.centavos > 0} />
          <Numero rotulo="Conversão" valor={pct(l.conversao)} />
        </div>
        <div className="hidden w-28 sm:block">
          <Minilinha valores={l.serie} rotulo={`Cliques de ${link.nome} no período`} />
        </div>
      </div>
      {l.celularPct !== null && <p className="mt-2 text-[11px] text-fire-suave">{l.celularPct}% dos cliques pelo celular</p>}
    </li>
  )
}

/** A aba Links: cliques por dia, os links com cliques, vendas e conversão, e criar link. */
export default function LinksPagina({ resumo, todas, erro, paginas, searchParams, agora }: {
  resumo: ResumoLinks
  todas: VendaCentral[]
  erro: string | null
  paginas: PaginaVenda[]
  searchParams?: Busca
  agora: Date
}) {
  const f = lerBusca({ p: searchParams?.p, de: searchParams?.de, ate: searchParams?.ate }, todas, agora, '30d')
  const { total, linhas, semLink } = resumo
  const ativos = linhas.filter((l) => l.link.ativo)
  const arquivados = linhas.filter((l) => !l.link.ativo)
  const nenhum = linhas.length === 0
  const celular = linhas.reduce((s, l) => s + (l.celularPct !== null ? Math.round((l.celularPct / 100) * l.cliques) : 0), 0)

  return (
    <>
      <Titulo titulo="Links" acao={<NovoLink />}>
        <p className="text-sm text-fire-suave">Páginas de venda dos apps e links rastreados</p>
      </Titulo>
      <PaginasVenda paginas={paginas} />

      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-t border-fire-borda pt-5">
        <div>
          <h2 className="text-base font-bold text-fire-texto">Links rastreados</h2>
          <RotuloPeriodo f={f} />
        </div>
      </div>
      <BarraFiltros caminho={rotaFire('/links')} f={f} soPeriodo />
      {erro && <div className="mb-5 rounded-xl border border-fire-vermelho/30 bg-fire-vermelho/[0.08] p-4 text-sm text-red-200">{erro}</div>}

      {nenhum ? (
        <div className="fire-painel mb-5 p-6 sm:p-8">
          <h2 className="text-lg font-bold text-fire-texto">Crie o primeiro link</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-fire-suave">
            Um link curto para cada lugar onde você posta (bio, stories, grupo, anúncio, e-mail). Aqui aparece quantas pessoas clicaram em cada um, por dia, e qual deles trouxe venda.
          </p>
          <ul className="mt-4 space-y-1.5 text-sm text-fire-suave">
            <li><span className="font-semibold text-fire-texto">Checkout próprio:</span> quem clicou e comprou em até 30 dias fica marcado com o link.</li>
            <li><span className="font-semibold text-fire-texto">Hotmart:</span> o código vai junto no link de pagamento e volta na venda.</li>
            <li><span className="font-semibold text-fire-texto">Qualquer endereço:</span> WhatsApp, YouTube, outra página: conta os cliques.</li>
          </ul>
          <div className="mt-5"><NovoLink rotulo="+ Criar link" /></div>
        </div>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Cartao rotulo="Cliques" valor={n(total.cliques)}>
              <Delta atual={total.cliques} anterior={resumo.anterior?.cliques} rotulo={f.intervalo.anterior?.rotulo} />
            </Cartao>
            <Cartao rotulo="Pessoas" valor={n(total.visitantes)}>
              <p className="mt-1 text-xs text-fire-suave">{total.cliques ? `${Math.round((celular / total.cliques) * 100)}% pelo celular` : 'clicaram nos links'}</p>
            </Cartao>
            <Cartao rotulo="Vendas pelos links" valor={<span className={total.centavos ? 'text-fire-verde' : ''}>{reais(total.centavos)}</span>}>
              <p className="mt-1 text-xs text-fire-suave">{total.vendas === 1 ? '1 venda' : `${n(total.vendas)} vendas`}</p>
            </Cartao>
            <Cartao rotulo="Conversão" valor={pct(total.conversao)}>
              <p className="mt-1 text-xs text-fire-suave">de quem clicou, quantos compraram</p>
            </Cartao>
          </div>

          <GraficoCliques
            serie={resumo.serie}
            granularidade={resumo.granularidade}
            porLink={ativos.filter((l) => l.cliques > 0).map((l) => ({ id: l.link.id, nome: l.link.nome, serie: l.serie }))}
          />

          <ul className="space-y-3">
            {ativos.map((l) => <Linha key={l.link.id} l={l} />)}
          </ul>
          {ativos.length === 0 && <p className="fire-painel p-4 text-sm text-fire-suave">Todos os links estão arquivados.</p>}

          {semLink.vendas > 0 && (
            <p className="mt-4 text-xs leading-relaxed text-fire-suave">
              Fora dos links: <span className="font-semibold text-fire-texto">{n(semLink.vendas)} {semLink.vendas === 1 ? 'venda paga' : 'vendas pagas'}</span> no período ({reais(semLink.centavos)}), de quem chegou direto, por indicação ou por link sem código.
            </p>
          )}

          {arquivados.length > 0 && (
            <details className="mt-6">
              <summary className="cursor-pointer text-sm font-semibold text-fire-suave hover:text-fire-texto">Arquivados ({arquivados.length})</summary>
              <ul className="mt-3 space-y-3">
                {arquivados.map((l) => <Linha key={l.link.id} l={l} />)}
              </ul>
            </details>
          )}
        </>
      )}
    </>
  )
}
