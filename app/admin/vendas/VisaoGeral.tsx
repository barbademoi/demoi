import { reais, reaisCurto, resumir, ultimasPagas, type VendaCentral } from '@/lib/centralVendas/regras'
import { resumirLucro, type Custo, type Taxas } from '@/lib/centralVendas/lucro'
import GraficoVendas from './GraficoVendas'
import RegistrarVenda from './RegistrarVenda'
import type { ProdutoAvulso } from './Produtos'
import { BarraFiltros, RotuloPeriodo, lerBusca, montarLink, type Busca } from './filtros'
import { AoVivo, Cartao, CartaoLucro, Delta, Grupo, Minilinha, Titulo } from './pecas'
import { rotaFire, rotaVisaoGeral } from '@/lib/centralVendas/rota'

/** A Visão geral inteira, sem buscar nada: a página passa os dados (e a prévia passa exemplos). */
export default function VisaoGeral({ todas, taxas, custos, erro, listaAvulsos, searchParams, agora }: {
  todas: VendaCentral[]
  taxas: Taxas
  custos: Custo[]
  erro: string | null
  listaAvulsos: ProdutoAvulso[]
  searchParams?: Busca
  agora: Date
}) {
  const f = lerBusca(searchParams, todas, agora)
  const filtros = { produto: f.produto, canal: f.canal }
  const r = resumir(todas, f.intervalo, filtros, agora)
  const l = resumirLucro(todas, f.intervalo, filtros, taxas, custos, agora)
  const rotuloAnterior = f.intervalo.anterior?.rotulo
  const ativos = listaAvulsos.filter((p) => p.ativo)
  const sugestoes = Array.from(new Set([...ativos.map((p) => p.nome), ...f.produtos]))
  const pctTaxas = l.brutoCentavos ? Math.round((l.taxasCentavos / l.brutoCentavos) * 1000) / 10 : 0

  return (
    <>
      <Titulo titulo="Visão geral" acao={<RegistrarVenda sugestoes={sugestoes} avulsos={ativos} />}>
        <RotuloPeriodo f={f} />
      </Titulo>

      <BarraFiltros caminho={rotaVisaoGeral()} f={f} />

      {erro ? (
        <div className="rounded-xl border border-fire-vermelho/30 bg-fire-vermelho/[0.08] p-4 text-sm text-red-200">{erro}</div>
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CartaoLucro l={l} rotuloAnterior={rotuloAnterior} className="sm:col-span-2 lg:row-span-2" />
            <Cartao rotulo="Faturamento bruto" valor={reais(r.faturamentoCentavos)} rodape={<Minilinha valores={r.serie.map((p) => p.totalCentavos)} rotulo={`Faturamento por ${r.granularidade} no período`} />}>
              {r.anterior && <Delta atual={r.faturamentoCentavos} anterior={r.anterior.faturamentoCentavos} rotulo={rotuloAnterior} />}
            </Cartao>
            <Cartao rotulo="Vendas pagas" valor={r.vendas} rodape={<Minilinha valores={r.serie.map((p) => p.vendas)} rotulo={`Vendas por ${r.granularidade} no período`} />}>
              {r.anterior && <Delta atual={r.vendas} anterior={r.anterior.vendas} rotulo={rotuloAnterior} />}
              <p className="mt-1 text-xs text-fire-suave">ticket médio {r.vendas ? reaisCurto(r.ticketCentavos) : '—'}</p>
            </Cartao>
            <Cartao rotulo="Taxas de pagamento" valor={reais(l.taxasCentavos)} href={rotaFire('/custos')}>
              <p className="mt-1 text-xs text-fire-suave">{pctTaxas.toLocaleString('pt-BR')}% do bruto</p>
            </Cartao>
            <Cartao
              rotulo="Aguardando pagamento"
              valor={r.pendentes.vendas}
              href={montarLink(rotaFire('/lista'), f.base, { status: 'pendente' })}
            >
              <p className="mt-1 text-xs text-fire-suave">
                {r.pendentes.vendas ? `${reaisCurto(r.pendentes.totalCentavos)} em pedidos abertos` : 'nenhum pedido aberto'}
              </p>
            </Cartao>
          </div>
          {(r.reembolsos.vendas > 0 || r.testes > 0) && (
            <p className="-mt-2 mb-5 text-xs text-fire-suave">
              {r.reembolsos.vendas > 0 && `${r.reembolsos.vendas} ${r.reembolsos.vendas === 1 ? 'reembolso' : 'reembolsos'} (${reaisCurto(r.reembolsos.totalCentavos)}) fora do faturamento.`}
              {r.reembolsos.vendas > 0 && r.testes > 0 && ' '}
              {r.testes > 0 && `${r.testes} ${r.testes === 1 ? 'compra' : 'compras'} de teste fora das contas.`}
            </p>
          )}

          <GraficoVendas serie={r.serie} granularidade={r.granularidade} />

          <div className="grid gap-3 lg:grid-cols-3">
            <Grupo titulo="Por produto" linhas={r.porProduto} total={r.faturamentoCentavos} />
            <Grupo titulo="Por canal" linhas={r.porCanal} total={r.faturamentoCentavos} />
            <AoVivo vendas={ultimasPagas(todas, filtros)} agora={agora} />
          </div>
        </>
      )}
    </>
  )
}
