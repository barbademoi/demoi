'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais, variacao, primeiroNome, pct } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import { SeloNivel } from '@/components/bm2/Conquistas'
import type { Nivel } from '@/lib/bm2/conquistas'

export interface LinhaEquipeV2 {
  id: string
  nome: string
  foto: string | null
  valor: number
  anterior: number
  atendimentos: number
  atingida: NomeFaixa | null
  proxima: { nome: NomeFaixa; alvo: number } | null
  falta: number
  topo: number
  temMeta: boolean
  porDia: number
  razao: number
  temRitmo: boolean
  sequencia: number
  pontos: number
  nivel: Nivel
  nivelMedia: number
  missoesFeitas: number
  missoesTotal: number
  medalhas: number
  medalhasTotal: number
  proximoNivel: string | null
  /** Faturamento ÷ atendimentos. */
  ticket: number | null
  /** Quanto entraria a mais no mês com o ticket da equipe (0 se já está acima). */
  ganhoTicket: number
  /** Produtos vendidos no Extrafix este mês (null = sem Extrafix ligado a ele). */
  produtos: number | null
}

export type Aba = 'meta' | 'evolucao' | 'ritmo' | 'ticket' | 'niveis' | 'pontos'
const PESO_NIVEL: Record<Nivel, number> = { senior: 3, pleno: 2, junior: 1, novo: 0 }

/** As visões da equipe. Trocar de aba só reordena: a cor segue a pessoa. */
export default function AbasEquipe({ linhas, temCampanha, labelAnterior, abaInicial = 'meta', ticketEquipe = null }: { linhas: LinhaEquipeV2[]; temCampanha: boolean; labelAnterior: string; abaInicial?: Aba; ticketEquipe?: number | null }) {
  const [aba, setAba] = useState<Aba>(abaInicial === 'pontos' && !temCampanha ? 'meta' : abaInicial)
  const abas: { id: Aba; rotulo: string }[] = [
    { id: 'meta', rotulo: 'Meta' },
    { id: 'evolucao', rotulo: 'Evolução' },
    { id: 'ritmo', rotulo: 'Ritmo' },
    { id: 'ticket', rotulo: 'Ticket' },
    { id: 'niveis', rotulo: 'Níveis' },
    ...(temCampanha ? [{ id: 'pontos' as Aba, rotulo: 'Pontos' }] : []),
  ]

  const ordenadas = useMemo(() => {
    const l = [...linhas]
    if (aba === 'meta') l.sort((a, b) => b.valor - a.valor)
    if (aba === 'evolucao') l.sort((a, b) => evol(b) - evol(a))
    if (aba === 'ritmo') l.sort((a, b) => (a.temRitmo ? a.razao : 9) - (b.temRitmo ? b.razao : 9))
    if (aba === 'pontos') l.sort((a, b) => b.pontos - a.pontos)
    if (aba === 'ticket') l.sort((a, b) => (b.ticket ?? -1) - (a.ticket ?? -1))
    if (aba === 'niveis') l.sort((a, b) => PESO_NIVEL[b.nivel] - PESO_NIVEL[a.nivel] || b.nivelMedia - a.nivelMedia || b.missoesFeitas - a.missoesFeitas)
    return l
  }, [linhas, aba])

  return (
    <div className="px-4">
      <div role="tablist" aria-label="Ver a equipe por" className="mb-4 grid gap-1 rounded-2xl bg-b2-sup2 p-1" style={{ gridTemplateColumns: `repeat(${abas.length}, minmax(0, 1fr))` }}>
        {abas.map((a) => (
          <button
            key={a.id}
            role="tab"
            type="button"
            aria-selected={aba === a.id}
            onClick={() => setAba(a.id)}
            className={`min-h-[40px] rounded-xl ${abas.length > 5 ? 'text-[11px]' : 'text-[12px]'} font-semibold transition ${aba === a.id ? 'bg-b2-sup text-b2-texto shadow' : 'text-b2-suave'}`}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      <p className="mb-3 text-[12px] text-b2-suave">
        {aba === 'meta' && 'Quem está mais perto da meta do mês.'}
        {aba === 'evolucao' && `Comparado ao mesmo ponto ${labelAnterior ? `de ${labelAnterior}` : 'do mês passado'}.`}
        {aba === 'ritmo' && 'Quem está mais atrás do ritmo da primeira faixa aparece primeiro.'}
        {aba === 'pontos' && 'Pontos da campanha do mês.'}
        {aba === 'ticket' && (ticketEquipe != null
          ? <>Ticket = faturamento ÷ atendimentos. O da equipe está em <span className="b2-num font-semibold text-b2-texto">{reais(ticketEquipe)}</span>. Para quem está abaixo, aparece quanto entraria a mais no mês com o ticket da equipe.</>
          : 'Ticket = faturamento ÷ atendimentos. Lance o faturamento e os atendimentos de cada um para ver aqui.')}
        {aba === 'niveis' && 'Nível pelos últimos 6 meses (quantas vezes bateu a meta), missões deste mês e medalhas. Toque no nome para ver tudo.'}
      </p>

      <ol className="space-y-2" role="tabpanel">
        {ordenadas.map((b, i) => (
          <li key={b.id}>
            <Link href={`/v2/equipe/${b.id}`} className="b2-cartao flex items-center gap-3 p-3">
              <span className="b2-num w-5 text-center text-[13px] text-b2-fraco">{i + 1}</span>
              <Avatar nome={b.nome} foto={b.foto} tamanho={40} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-semibold">{primeiroNome(b.nome)}</span>
                  <Destaque b={b} aba={aba} />
                </div>
                <Detalhe b={b} aba={aba} ticketEquipe={ticketEquipe} />
              </div>
              <Icone nome="seta" tamanho={18} className="shrink-0 text-b2-fraco" />
            </Link>
          </li>
        ))}
      </ol>
      {linhas.length === 0 && <p className="py-8 text-center text-b2-suave">Nenhum barbeiro ativo.</p>}
    </div>
  )
}

function evol(b: LinhaEquipeV2) {
  return b.anterior > 0 ? (b.valor - b.anterior) / b.anterior : b.valor > 0 ? 0.0001 : -9
}

function Destaque({ b, aba }: { b: LinhaEquipeV2; aba: Aba }) {
  if (aba === 'evolucao') {
    const v = variacao(b.valor, b.anterior)
    if (!v) return <span className="text-[13px] text-b2-fraco">sem comparação</span>
    const sobe = b.valor >= b.anterior
    return (
      <span className={`inline-flex items-center gap-1 text-[14px] font-semibold ${sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
        <Icone nome={sobe ? 'subiu' : 'desceu'} tamanho={14} />
        <span className="b2-num">{v}</span>
      </span>
    )
  }
  if (aba === 'ritmo') {
    if (!b.temRitmo) return <span className="text-[13px] text-b2-fraco">—</span>
    const ok = b.razao >= 1
    return (
      <span className={`inline-flex items-center gap-1 text-[13px] font-semibold ${ok ? 'text-b2-bom-texto' : b.razao < 0.8 ? 'text-b2-alerta-texto' : 'text-b2-suave'}`}>
        <Icone nome={ok ? 'ok' : 'alerta'} tamanho={14} />
        {ok ? 'No ritmo' : `${pct((1 - b.razao) * 100)} atrás`}
      </span>
    )
  }
  if (aba === 'pontos') return <span className="b2-num text-[15px] font-semibold">{b.pontos} pts</span>
  if (aba === 'niveis') return <SeloNivel nivel={b.nivel} />
  if (aba === 'ticket') return b.ticket != null ? <span className="b2-num text-[15px] font-semibold">{reais(b.ticket)}</span> : <span className="text-[13px] text-b2-fraco">—</span>
  return <span className="b2-num text-[15px] font-semibold">{reais(b.valor)}</span>
}

function Detalhe({ b, aba, ticketEquipe = null }: { b: LinhaEquipeV2; aba: Aba; ticketEquipe?: number | null }) {
  if (aba === 'meta') {
    const w = b.topo > 0 ? Math.min(100, (b.valor / b.topo) * 100) : 0
    return (
      <>
        <div className="mt-1.5 h-1.5 rounded-full bg-b2-sup3"><div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${w}%` }} /></div>
        <p className="mt-1 text-[12px] text-b2-suave">
          {b.atingida ? `${NOMES_FAIXA[b.atingida]} ✓` : b.temMeta ? 'Nenhuma faixa ainda' : 'Sem meta cadastrada'}
          {b.proxima ? ` · faltam ${reais(b.falta)} para o ${NOMES_FAIXA[b.proxima.nome]}` : ''}
        </p>
      </>
    )
  }
  if (aba === 'evolucao') {
    return <p className="mt-0.5 text-[12px] text-b2-suave"><span className="b2-num">{reais(b.valor)}</span> agora · <span className="b2-num">{reais(b.anterior)}</span> no mesmo ponto</p>
  }
  if (aba === 'ritmo') {
    return (
      <p className="mt-0.5 text-[12px] text-b2-suave">
        {b.proxima ? <>Precisa de <span className="b2-num text-b2-texto">{reais(b.porDia)}</span> por dia para o {NOMES_FAIXA[b.proxima.nome]}</> : b.temMeta ? 'Bateu todas as faixas' : 'Sem meta cadastrada'}
        {b.sequencia >= 2 ? ` · ${b.sequencia} lançamentos no ritmo` : ''}
      </p>
    )
  }
  if (aba === 'niveis') {
    return (
      <p className="mt-0.5 text-[12px] text-b2-suave">
        Missões: <span className="b2-num text-b2-texto">{b.missoesFeitas}/{b.missoesTotal}</span>
        {' · '}Medalhas: <span className="b2-num text-b2-texto">{b.medalhas}/{b.medalhasTotal}</span>
        {b.proximoNivel ? ` · ${b.proximoNivel}` : ' · no topo'}
      </p>
    )
  }
  if (aba === 'ticket') {
    const porAt = b.produtos != null && b.atendimentos > 0 ? b.produtos / b.atendimentos : null
    return (
      <p className="mt-0.5 text-[12px] text-b2-suave">
        {b.ticket == null
          ? 'Falta faturamento ou atendimentos'
          : b.ganhoTicket > 0
            ? <>Com o ticket da equipe: <span className="b2-num text-b2-texto">+{reais(b.ganhoTicket)}</span> no mês</>
            : <>{b.atendimentos} atendimentos · {ticketEquipe != null && b.ticket > ticketEquipe ? 'acima do' : 'igual ao'} ticket da equipe</>}
        {b.produtos != null && <> · {b.produtos} {b.produtos === 1 ? 'produto' : 'produtos'}{porAt != null ? ` (${porAt.toFixed(2).replace('.', ',')} por atendimento)` : ''}</>}
      </p>
    )
  }
  return <p className="mt-0.5 text-[12px] text-b2-suave"><span className="b2-num">{reais(b.valor)}</span> no mês · {b.atendimentos} atendimentos</p>
}
