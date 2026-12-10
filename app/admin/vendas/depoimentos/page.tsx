import type { Metadata } from 'next'
import Link from 'next/link'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { todosOsDepoimentos, type LinhaDepoimento } from '@/lib/depoimentos/servidor'
import { CAMPANHA_ATIVA, VAGAS } from '@/lib/depoimentos/regras'
import { Titulo } from '../pecas'
import DepoimentoCartao from './DepoimentoCartao'
import { rotaFire } from '@/lib/centralVendas/rota'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Depoimentos' }

const FILTROS = [
  { s: 'enviado', rotulo: 'Para avaliar' },
  { s: 'escolhido', rotulo: 'Escolhidos' },
  { s: 'recusado', rotulo: 'Não escolhidos' },
  { s: 'todos', rotulo: 'Todos' },
] as const

/**
 * DEMÔI FIRE · Depoimentos (/admin/vendas/depoimentos). Os depoimentos
 * escritos dentro dos 3 apps, do mais forte para o mais fraco. Escolher
 * libera 1 ano do app pedido. Regras em lib/depoimentos.
 */
export default async function Page({ searchParams }: { searchParams?: { s?: string } }) {
  await exigirAdminCentral()
  let todos: LinhaDepoimento[] = []
  let erro: string | null = null
  try {
    todos = await todosOsDepoimentos()
  } catch (e) {
    erro = `Não consegui ler os depoimentos: ${(e as Error).message}`
  }
  const filtro = FILTROS.find((f) => f.s === searchParams?.s)?.s ?? 'enviado'
  const conta = (s: string) => todos.filter((d) => d.status === s).length
  const escolhidos = conta('escolhido')
  const lista = filtro === 'todos' ? todos : todos.filter((d) => d.status === filtro)
  return (
    <div className="mx-auto max-w-4xl">
      <Titulo titulo="Depoimentos">
        <p className="text-sm text-fire-suave">
          Escritos dentro do BarberMeta, do Tarefix e do Extrafix. Escolher libera na hora 1 ano do app que a pessoa pediu.
          {!CAMPANHA_ATIVA && ' Campanha desligada (popup e menu fora do ar).'}
        </p>
      </Titulo>
      <div className="mb-5 grid grid-cols-3 gap-3">
        <div className="fire-painel p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">Escolhidos</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-fire-texto">{escolhidos}<span className="text-base text-fire-suave">/{VAGAS}</span></p>
        </div>
        <div className="fire-painel p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">Para avaliar</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-fire-texto">{conta('enviado')}</p>
        </div>
        <div className="fire-painel p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">Recebidos</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-fire-texto">{todos.length}</p>
        </div>
      </div>
      <nav className="mb-4 flex gap-2 overflow-x-auto [scrollbar-width:none]" aria-label="Filtrar depoimentos">
        {FILTROS.map((f) => (
          <Link
            key={f.s}
            href={`${rotaFire('/depoimentos')}?s=${f.s}`}
            aria-current={filtro === f.s ? 'page' : undefined}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${filtro === f.s ? 'border-fire-marca/60 bg-fire-marca/15 text-fire-texto' : 'border-fire-borda text-fire-suave hover:text-fire-texto'}`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>
      {erro && <p className="fire-painel mb-4 p-4 text-sm text-fire-vermelho">{erro}</p>}
      {!erro && lista.length === 0 && (
        <p className="fire-painel p-6 text-center text-sm text-fire-suave">
          {todos.length === 0 ? 'Nenhum depoimento ainda. O popup aparece nos 3 apps a cada 3 dias para quem não enviou.' : 'Nada neste filtro.'}
        </p>
      )}
      <div className="space-y-4">
        {lista.map((d) => (
          <DepoimentoCartao key={d.id} d={d} vagasCheias={escolhidos >= VAGAS} />
        ))}
      </div>
    </div>
  )
}
