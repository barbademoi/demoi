import Link from 'next/link'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { nivelPorId } from '@/lib/tarefix/planoVendasRegras'
import type { ResumoVendaMes } from '@/lib/tarefix/planoVendasRegras'
import type { ProgressoMes } from '@/lib/tarefix/vendasPainelRegras'

/* Peças das telas do módulo PLANO DE VENDAS no painel do dono (separado das tarefas). */

export const NEON = '#39FF14'
export const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const reaisInteiro = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const ABAS = [
  { id: 'hoje', rotulo: 'Hoje', href: '/tarefix/painel/vendas' },
  { id: 'mes', rotulo: 'Mês', href: '/tarefix/painel/vendas/mes' },
  { id: 'planos', rotulo: 'Planos', href: '/tarefix/painel/plano-vendas' },
  { id: 'catalogo', rotulo: 'Catálogo', href: '/tarefix/painel/vendas/catalogo' },
] as const

/** Título do módulo + abas Hoje | Mês | Planos. */
export function CabecalhoVendas({ aba }: { aba: (typeof ABAS)[number]['id'] }) {
  // xf-cabecalho: dentro do BarberMeta 2.0 o topo e as abas já são os da casca (some lá)
  return (
    <div className="xf-cabecalho">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="xf-logo-modulo">
          <LogoExtrafix tamanho={30} sobre="claro" />
          <p className="mt-1.5 text-sm font-bold text-tf-suave">Plano de vendas da equipe</p>
        </div>
        <Link href="/tarefix/painel/vendas/como-usar" className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-tf-borda px-3 text-sm font-bold text-tf-suave hover:bg-tf-marca-clara/50">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0E7A3B] text-xs font-black text-white" aria-hidden>
            ?
          </span>
          Como usar
        </Link>
      </div>
      <h1 className="sr-only">EXTRAFIX</h1>
      <nav className="mb-5 grid grid-cols-4 gap-1 rounded-2xl bg-tf-card p-1" aria-label="EXTRAFIX">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            href={a.href}
            aria-current={a.id === aba ? 'page' : undefined}
            className={`flex min-h-[44px] items-center justify-center rounded-xl font-bold transition ${a.id === aba ? 'bg-[#0E7A3B] text-white' : 'text-tf-suave hover:bg-tf-marca-clara/50'}`}
          >
            {a.rotulo}
          </Link>
        ))}
      </nav>
    </div>
  )
}

/** Cartão escuro com o total em verde neon (mesma cara das notificações de venda). */
export function CartaoTotal({ rotulo, valor, linhas }: { rotulo: string; valor: number; linhas: React.ReactNode[] }) {
  return (
    <section className="rounded-3xl p-5 text-white" style={{ background: 'radial-gradient(circle at 25% 20%, #12451a 0%, #0a2410 55%, #06120a 100%)' }}>
      <p className="text-xs font-black uppercase tracking-[0.2em] text-[#b9ffb0]">{rotulo}</p>
      <p className="mt-1 flex items-start font-black leading-none" style={{ color: NEON, textShadow: '0 0 18px rgba(57,255,20,0.55)' }}>
        <span className="mr-1 mt-1 text-2xl">R$</span>
        <span className="text-5xl tracking-tight">{valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
      </p>
      <div className="mt-3 space-y-0.5 text-sm text-white/80">
        {linhas.map((l, i) => (
          <p key={i}>{l}</p>
        ))}
      </div>
    </section>
  )
}

/** Barrinha do andamento da meta do mês do barbeiro (em % da meta combinada). */
export function MetaMes({ mes, cheioMes, semValor }: { mes: ProgressoMes | null; cheioMes: number; semValor?: boolean }) {
  if (!mes) return semValor ? null : <p className="text-xs text-tf-suave">{reais(cheioMes)} vendidos no mês</p>
  const nivel = nivelPorId(mes.nivel)
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-xs font-bold text-tf-suave">
        <span>
          Meta do mês{nivel ? ` · ${nivel.emoji} Plano ${nivel.rotulo}` : ''}
        </span>
        <span className={mes.pct >= 100 ? 'text-[#0E7A3B]' : ''}>{mes.pct}%{mes.pct >= 100 ? ' 🏆' : ''}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-tf-borda">
        <div className="h-full rounded-full bg-gradient-to-r from-[#0E7A3B] to-[#39FF14]" style={{ width: `${mes.pct}%` }} />
      </div>
      {!semValor && <p className="mt-1 text-xs text-tf-suave">{reais(cheioMes)} vendidos no mês</p>}
    </div>
  )
}

/** Cada serviço do plano no mês: vendidas / meta. */
export function ServicosMes({ servicos, atual }: { servicos: ResumoVendaMes[]; atual: boolean }) {
  const metas = servicos.filter((v) => v.tipo === 'mes')
  const doDia = servicos.filter((v) => v.tipo === 'dia')
  return (
    <div className="mt-3 space-y-2.5">
      {metas.map((v) => {
        const bateu = v.feitas >= v.meta
        return (
          <div key={v.id}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-bold">{v.titulo}</span>
              <span className={`shrink-0 font-bold ${bateu ? 'text-[#0E7A3B]' : 'text-tf-suave'}`}>
                {v.feitas}/{v.meta}
                {bateu ? ' 🏆' : !atual ? ' · não bateu' : ''}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-tf-borda">
              <div className={`h-full rounded-full ${bateu ? 'bg-[#0E7A3B]' : 'bg-[#D4A017]'}`} style={{ width: `${Math.min(100, Math.round((v.feitas / v.meta) * 100))}%` }} />
            </div>
          </div>
        )
      })}
      {doDia.map((v) => (
        <div key={v.id} className="flex items-baseline justify-between gap-2 text-sm">
          <span className="font-bold">{v.titulo}</span>
          <span className="shrink-0 text-tf-suave">
            vendeu em <b className="text-tf-texto">{v.feitas}</b> de {v.meta} dia{v.meta === 1 ? '' : 's'}
          </span>
        </div>
      ))}
    </div>
  )
}

export function SemPlano() {
  return (
    <div className="tf-cartao flex flex-col items-center gap-3 px-6 py-10 text-center">
      <p className="text-lg font-extrabold">Nenhum plano de vendas ainda</p>
      <p className="text-tf-suave">Monte o plano de cada colaborador: o que ele oferece, as metas do mês e o lembrete de hora em hora.</p>
      <Link href="/tarefix/painel/plano-vendas" className="tf-botao">
        Montar planos
      </Link>
    </div>
  )
}
