import Link from 'next/link'
import {
  FILTROS, ROTULO_FILTRO, buscarPessoas, contarPessoas, ehFiltro, ordenarPessoas, passaFiltro,
  type Filtro, type Pessoa,
} from '@/lib/centralVendas/pessoas'
import { Chip } from '../filtros'
import { Cartao, Titulo } from '../pecas'
import ConcederAcesso from './ConcederAcesso'
import PessoaCartao from './PessoaCartao'
import { rotaFire } from '@/lib/centralVendas/rota'

export type BuscaAcessos = { f?: string; q?: string; n?: string }
const POR_PAGINA = 60

function link(b: { f: Filtro; q: string; n?: number }) {
  const p = new URLSearchParams()
  if (b.f !== 'todos') p.set('f', b.f)
  if (b.q) p.set('q', b.q)
  if (b.n) p.set('n', String(b.n))
  const s = p.toString()
  return s ? `${rotaFire('/acessos')}?${s}` : rotaFire('/acessos')
}

/** A aba Acessos: todas as pessoas (um login = os 3 apps), quem usou e o que cada uma tem. */
export default function AcessosPagina({ pessoas, erro, searchParams, agora, euId }: { pessoas: Pessoa[]; erro: string | null; searchParams?: BuscaAcessos; agora: Date; euId: string }) {
  const filtro: Filtro = ehFiltro(searchParams?.f) ? searchParams!.f : 'todos'
  const q = (searchParams?.q ?? '').slice(0, 80)
  const n = Math.min(Math.max(Number(searchParams?.n) || POR_PAGINA, POR_PAGINA), 2000)
  const c = contarPessoas(pessoas, agora)
  const achadas = buscarPessoas(pessoas, q)
  const lista = ordenarPessoas(achadas.filter((p) => passaFiltro(p, filtro, agora)))
  const contaFiltro = (f: Filtro) => achadas.filter((p) => passaFiltro(p, f, agora)).length
  const mentoradosVencendo = pessoas.filter((p) => p.mentorado && passaFiltro(p, 'vencendo', agora)).length

  return (
    <>
      <Titulo titulo="Acessos" acao={<ConcederAcesso />}>
        <p className="text-sm text-fire-suave">Um login vale para o BarberMeta, o Tarefix e o Extrafix. Libere, renove ou tire cada app daqui.</p>
      </Titulo>

      {erro ? (
        <div className="rounded-xl border border-fire-vermelho/30 bg-fire-vermelho/[0.08] p-4 text-sm text-red-200">{erro}</div>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Cartao rotulo="Usaram hoje" valor={c.hoje} href={link({ f: 'entraram', q: '' })}>
              <p className="mt-1 text-xs text-fire-suave">{c.semana} nos últimos 7 dias</p>
            </Cartao>
            <Cartao rotulo="Pessoas com login" valor={c.total}>
              <p className="mt-1 text-xs text-fire-suave">{c.nunca} nunca entraram</p>
            </Cartao>
            <Cartao rotulo="Mentorados" valor={c.mentorados} href={link({ f: 'mentorados', q: '' })}>
              <p className="mt-1 text-xs text-fire-suave">{mentoradosVencendo ? `${mentoradosVencendo} com acesso vencendo em 30 dias` : 'nenhum acesso vencendo'}</p>
            </Cartao>
            <div className="fire-painel p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">Com acesso agora</p>
              <dl className="mt-2 space-y-1 text-sm">
                {(
                  [
                    ['BarberMeta', c.barbermeta, 'barbermeta'],
                    ['Tarefix', c.tarefix, 'tarefix'],
                    ['Extrafix', c.extrafix, 'extrafix'],
                  ] as const
                ).map(([nome, v, f]) => (
                  <div key={f} className="flex items-baseline justify-between gap-2">
                    <dt>
                      <Link href={link({ f, q: '' })} className="text-fire-suave hover:text-fire-texto">{nome}</Link>
                    </dt>
                    <dd className="font-bold tabular-nums text-fire-texto">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="fire-painel mb-4 space-y-3 p-4">
            <form action={rotaFire('/acessos')} method="get" className="flex gap-2">
              {filtro !== 'todos' && <input type="hidden" name="f" value={filtro} />}
              <input type="search" name="q" defaultValue={q} placeholder="Buscar por nome, e-mail, barbearia ou WhatsApp" className="input h-10 min-w-0 flex-1 px-3 text-sm" />
              <button type="submit" className="rounded-xl border border-fire-borda px-4 text-sm font-semibold text-fire-texto hover:border-fire-marca/50">Buscar</button>
            </form>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0">
              {FILTROS.map((f) => (
                <Chip key={f} href={link({ f, q })} ativo={filtro === f}>
                  {ROTULO_FILTRO[f]} · {contaFiltro(f)}
                </Chip>
              ))}
            </div>
          </div>

          <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fire-suave">
            <span>{lista.length} pessoa{lista.length === 1 ? '' : 's'}{q ? ` para “${q}”` : ''} · quem usou por último primeiro</span>
            <span className="flex items-center gap-2">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-fire-marca" />ligado</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-amber-300" />vence em 30 dias</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-fire-vermelho" />vencido</span>
            </span>
          </p>
          {lista.length === 0 ? (
            <p className="fire-painel p-6 text-center text-sm text-fire-suave">Ninguém aqui.</p>
          ) : (
            <ul className="space-y-2">
              {lista.slice(0, n).map((p) => (
                <PessoaCartao key={p.id} p={p} agora={agora.getTime()} euId={euId} />
              ))}
            </ul>
          )}
          {lista.length > n && (
            <div className="mt-4 text-center">
              <Link href={link({ f: filtro, q, n: n + POR_PAGINA * 2 })} scroll={false} className="inline-block rounded-xl border border-fire-borda px-4 py-2 text-sm font-semibold text-fire-texto hover:border-fire-marca/50">
                Ver mais ({lista.length - n})
              </Link>
            </div>
          )}
        </>
      )}
    </>
  )
}
