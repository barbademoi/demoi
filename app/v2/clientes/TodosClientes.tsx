'use client'

import { useMemo, useState } from 'react'
import { primeiroNome } from '@/lib/bm2/formato'

export interface LinhaCliente {
  chave: string
  nome: string
  barbeiro: string
  visitas: number
  /** De quantos em quantos dias costuma vir (null com 1 vinda). */
  intervalo: number | null
  ultima: string
  diasSemVir: number
  assinante: boolean
  /** Veio alguma vez pelo clube, mesmo sem estar ativo agora. */
  jaFoiClube: boolean
}

type Filtro = 'todos' | 'clube' | 'avulsos'
const POR_PAGINA = 40
const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const semAcento = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Todos os clientes dos relatórios: frequência e clube de cada um, com busca. */
export default function TodosClientes({ clientes }: { clientes: LinhaCliente[] }) {
  const [busca, setBusca] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [mostrar, setMostrar] = useState(POR_PAGINA)

  const lista = useMemo(() => {
    const b = semAcento(busca.trim())
    return clientes
      .filter((c) => (filtro === 'clube' ? c.assinante : filtro === 'avulsos' ? !c.assinante : true))
      .filter((c) => !b || semAcento(c.nome).includes(b) || semAcento(c.barbeiro).includes(b))
  }, [clientes, busca, filtro])

  const nClube = clientes.filter((c) => c.assinante).length
  const chips: { f: Filtro; r: string }[] = [
    { f: 'todos', r: `Todos (${clientes.length})` },
    { f: 'clube', r: `Clube (${nClube})` },
    { f: 'avulsos', r: `Avulsos (${clientes.length - nClube})` },
  ]

  return (
    <section className="b2-cartao p-4">
      <h2 className="b2-titulo text-[17px] font-bold">Todos os clientes</h2>
      <p className="mt-0.5 text-[13px] text-b2-suave">Quantas vezes veio, de quantos em quantos dias costuma vir e se é do clube (veio pelo clube nos últimos 60 dias).</p>
      <input
        type="search"
        value={busca}
        onChange={(e) => { setBusca(e.target.value); setMostrar(POR_PAGINA) }}
        placeholder="Buscar cliente ou barbeiro"
        aria-label="Buscar cliente ou barbeiro"
        className="mt-3 w-full rounded-xl border border-b2-borda bg-b2-sup2 px-3 py-2.5 text-[14px] outline-none focus:border-[rgb(var(--b2-ouro))]"
      />
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Filtrar">
        {chips.map((c) => (
          <button
            key={c.f}
            type="button"
            aria-pressed={filtro === c.f}
            onClick={() => { setFiltro(c.f); setMostrar(POR_PAGINA) }}
            className={`rounded-full px-3 py-1.5 text-[12px] font-semibold ${filtro === c.f ? 'b2-metal-fundo text-[rgb(var(--b2-sobre-ouro))]' : 'bg-b2-sup2 text-b2-suave'}`}
          >
            {c.r}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <p className="mt-3 text-[13px] text-b2-fraco">Nenhum cliente com esse nome.</p>
      ) : (
        <ul className="mt-2 divide-y divide-b2-borda">
          {lista.slice(0, mostrar).map((c) => (
            <li key={c.chave} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[14px] font-semibold">{c.nome}</span>
                  {c.assinante ? (
                    <span className="shrink-0 rounded-full b2-metal-fundo px-1.5 py-px text-[10px] font-extrabold uppercase tracking-wide text-[rgb(var(--b2-sobre-ouro))]">Clube</span>
                  ) : c.jaFoiClube ? (
                    <span className="shrink-0 rounded-full bg-b2-sup2 px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-b2-suave">Ex-clube</span>
                  ) : null}
                </span>
                <span className="block truncate text-[12px] text-b2-suave">
                  {primeiroNome(c.barbeiro) || '—'} · última vez {dataCurta(c.ultima)} ({c.diasSemVir === 0 ? 'hoje' : `há ${c.diasSemVir} ${c.diasSemVir === 1 ? 'dia' : 'dias'}`})
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="b2-num block text-[14px] font-bold">{c.visitas}×</span>
                <span className="block text-[12px] text-b2-suave">{c.intervalo ? `a cada ${c.intervalo} dias` : '1ª vinda'}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {lista.length > mostrar && (
        <button type="button" className="b2-botao-2 mt-3 w-full" onClick={() => setMostrar((m) => m + POR_PAGINA)}>
          Mostrar mais ({lista.length - mostrar})
        </button>
      )}
    </section>
  )
}
