import { NOME_STATUS, reaisCurto, vendasDoPeriodo, type StatusVenda, type VendaCentral } from '@/lib/centralVendas/regras'
import ListaVendas from '../ListaVendas'
import RegistrarVenda from '../RegistrarVenda'
import type { ProdutoAvulso } from '../Produtos'
import { BarraFiltros, Chip, RotuloPeriodo, lerBusca, montarLink, type Busca } from '../filtros'
import { Titulo } from '../pecas'
import { rotaFire } from '@/lib/centralVendas/rota'

const STATUS: StatusVenda[] = ['pago', 'pendente', 'reembolsado', 'cancelado', 'teste']
const PLURAL: Record<StatusVenda, string> = { pago: 'Pagas', pendente: 'Aguardando', reembolsado: 'Reembolsadas', cancelado: 'Canceladas', teste: 'Teste' }
export const LIMITE = 500

/** A aba Vendas: todas as vendas do período, com filtro de status. */
export default function ListaPagina({ todas, erro, listaAvulsos, searchParams, agora }: {
  todas: VendaCentral[]
  erro: string | null
  listaAvulsos: ProdutoAvulso[]
  searchParams?: Busca
  agora: Date
}) {
  const f = lerBusca(searchParams, todas, agora)
  const status = STATUS.includes(searchParams?.status as StatusVenda) ? (searchParams!.status as StatusVenda) : null
  const filtros = { produto: f.produto, canal: f.canal }
  const doPeriodo = vendasDoPeriodo(todas, f.intervalo, filtros)
  const lista = status ? doPeriodo.filter((v) => v.status === status) : doPeriodo
  const conta = (s: StatusVenda) => doPeriodo.filter((v) => v.status === s)
  const ativos = listaAvulsos.filter((p) => p.ativo)
  const sugestoes = Array.from(new Set([...ativos.map((p) => p.nome), ...f.produtos]))
  const base = { ...f.base, status: status ?? undefined }
  const total = lista.reduce((s, v) => s + v.valorCentavos, 0)

  return (
    <>
      <Titulo titulo="Vendas" acao={<RegistrarVenda sugestoes={sugestoes} avulsos={ativos} />}>
        <RotuloPeriodo f={f} />
      </Titulo>
      <BarraFiltros caminho={rotaFire('/lista')} f={f} extra={{ status: status ?? undefined }} />
      {erro ? (
        <div className="rounded-xl border border-fire-vermelho/30 bg-fire-vermelho/[0.08] p-4 text-sm text-red-200">{erro}</div>
      ) : (
        <>
          <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:flex-wrap">
            <Chip href={montarLink(rotaFire('/lista'), base, { status: undefined })} ativo={!status}>Todas · {doPeriodo.length}</Chip>
            {STATUS.map((s) => {
              const n = conta(s).length
              if (!n && s !== 'pago' && s !== 'pendente') return null
              return <Chip key={s} href={montarLink(rotaFire('/lista'), base, { status: s })} ativo={status === s}>{PLURAL[s]} · {n}</Chip>
            })}
          </div>
          <p className="mb-3 text-xs text-fire-suave">
            {status ? `${NOME_STATUS[status]}: ` : ''}{lista.length} {lista.length === 1 ? 'registro' : 'registros'} · {reaisCurto(total)}
            {status === 'pendente' && ' · pedidos abertos que ainda não pagaram'}
          </p>
          <ListaVendas vendas={lista.slice(0, LIMITE)} total={lista.length} limite={LIMITE} />
        </>
      )}
    </>
  )
}
