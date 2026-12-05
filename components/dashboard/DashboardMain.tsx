'use client'

import { useState, useMemo } from 'react'
import CircularProgress from './CircularProgress'
import RingsProgress from './RingsProgress'
import CopiarLinkBtn from './CopiarLinkBtn'
import EditarBarbeiroModal from './EditarBarbeiroModal'
import ComunidadeCard from './ComunidadeCard'
import OfertaAppsCard from '@/components/apps/OfertaAppsCard'
import LancamentosBarbeiroModal from './LancamentosBarbeiroModal'
import ComparativoMesAnterior from '@/components/autonomo/ComparativoMesAnterior'
import ComparativoPeriodo from './ComparativoPeriodo'
import ProjecaoFechamento, { type ProjecaoCasa } from './ProjecaoFechamento'
import CardRanking from './CardRanking'
import HistoricoMeses from '@/components/autonomo/HistoricoMeses'
import TicketMedio from '@/components/autonomo/TicketMedio'
import { formatBRL, nomeMes, TIER_CONFIG, calcProgresso, calcTier } from '@/lib/utils'
import { calcularRitmo } from '@/lib/ritmo'
import { nomeValor } from '@/lib/rotuloValor'
import type { MetaIndividual, ModoPontos, CampanhaComDetalhes } from '@/types/database'
import type { ComparativoPeriodo as ComparativoPeriodoDados, EscopoComparativo } from '@/lib/comparativoPeriodo'
import type { ProjecaoDoCiclo } from '@/lib/projecao/servidor'
import type { PremiacaoResumo } from '@/lib/premios'

type BarbeiroRow = {
  id: string
  nome: string
  foto_url: string | null
  tipo: 'barbeiro' | 'recepcionista'
  link_codigo: string
  barbearia_id: string
  ativo: boolean
  created_at: string
  dias_trabalho_mes: number | null
  comissao: number
  metaInd: MetaIndividual | null
  // passthrough for EditarBarbeiroModal / LancamentoForm
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any
}

type MetaSimples = {
  id: string
  meta_coletiva: number
  meta_coletiva_bronze?: number
  meta_coletiva_prata?: number
  premio_coletivo: string | null
  premio_coletivo_bronze?: string | null
  premio_coletivo_prata?: string | null
  faturamento_acumulado: number
}

interface Props {
  isAutonomo: boolean
  cicloLabel: string
  comissaoMesAnterior: number
  historicoMeses: { mes: number; ano: number; comissao: number; atendimentos: number; label: string }[]
  historicoPorBarbeiro: Record<string, { mes: number; ano: number; comissao: number; atendimentos: number; label: string }[]>
  historicoBarbearia: { mes: number; ano: number; comissao: number; atendimentos: number; label: string }[]
  faturamentoMesAnterior: number
  comparativo: ComparativoPeriodoDados
  projecao: ProjecaoDoCiclo | null
  premiacao: PremiacaoResumo
  meta: MetaSimples | null
  faturamentoExibido: number
  progressoColetivo: number
  progressoColetivoBronze: number
  progressoColetivoPrata: number
  rankingBarbeiros: BarbeiroRow[]
  rankingRecepcionistas: BarbeiroRow[]
  modoAtual: ModoPontos
  campanha: CampanhaComDetalhes | null
  pontosMap: Record<string, number>
  pontosHojePorBarbeiro: Record<string, number>
  rankingPontosBarb: { id: string; pts: number }[]
  rankingPontosRecep: { id: string; pts: number }[]
  mes: number
  ano: number
  diaAtual: number
  diasRestantes: number
  diasUteisCorridos: number
  diasUteisRestantes: number
  diasTrabalhoPadrao: number | null
  diasCorridosCiclo: number
  totalDiasCiclo: number
  faturamentoEditSlot: React.ReactNode
  mostrarTicketMedio: boolean
  mostrarFaturamentoGeral: boolean
  modoMeta: 'faturamento' | 'comissao' | 'ambos'
  baseMeta: 'faturamento' | 'comissao'
}

function tierBorderClass(tier: string | null) {
  if (tier === 'ouro')   return 'border-yellow-400/70'
  if (tier === 'prata')  return 'border-slate-300/70'
  if (tier === 'bronze') return 'border-amber-600/70'
  return 'border-cream-border'
}

function tierGlowClass(tier: string | null) {
  if (tier === 'ouro')   return '0 0 18px 4px rgba(250,204,21,0.35)'
  if (tier === 'prata')  return '0 0 18px 4px rgba(203,213,225,0.35)'
  if (tier === 'bronze') return '0 0 18px 4px rgba(180,120,60,0.35)'
  return 'none'
}

export default function DashboardMain({
  isAutonomo,
  cicloLabel,
  comissaoMesAnterior,
  historicoMeses,
  historicoPorBarbeiro,
  historicoBarbearia,
  faturamentoMesAnterior,
  comparativo,
  projecao,
  premiacao,
  meta,
  faturamentoExibido,
  progressoColetivo,
  progressoColetivoBronze,
  progressoColetivoPrata,
  rankingBarbeiros,
  rankingRecepcionistas,
  modoAtual,
  campanha,
  pontosMap,
  pontosHojePorBarbeiro,
  rankingPontosBarb,
  rankingPontosRecep,
  mes,
  ano,
  diaAtual,
  diasRestantes,
  diasUteisCorridos,
  diasUteisRestantes,
  diasTrabalhoPadrao,
  diasCorridosCiclo,
  totalDiasCiclo,
  faturamentoEditSlot,
  mostrarTicketMedio,
  mostrarFaturamentoGeral,
  modoMeta,
  baseMeta,
}: Props) {
  const todos = [...rankingBarbeiros, ...rankingRecepcionistas]
  // Em modo autônomo, força filtro no único barbeiro (não mostra pills nem ranking)
  const autonomoBarbeiro = isAutonomo ? rankingBarbeiros[0] ?? null : null
  const [filtro, setFiltro] = useState<'todos' | string>(autonomoBarbeiro ? autonomoBarbeiro.id : 'todos')

  const barbeiroSel = filtro !== 'todos' ? todos.find(b => b.id === filtro) ?? null : null

  const pillBase = 'px-3 py-1.5 rounded-full text-xs font-sans font-semibold transition-all border'
  const pillActive = 'bg-primary text-white border-primary shadow-lg shadow-primary/20'
  const pillInactive = 'text-text-muted border-border hover:text-text hover:border-text-muted bg-transparent'

  return (
    <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">

      {/* Filter pills (escondidos no modo autônomo) */}
      {!isAutonomo && (
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setFiltro('todos')}
            className={`${pillBase} ${filtro === 'todos' ? pillActive : pillInactive}`}
          >
            Todos
          </button>
          {todos.map(b => (
            <button
              key={b.id}
              onClick={() => setFiltro(b.id)}
              className={`${pillBase} ${filtro === b.id ? pillActive : pillInactive}`}
            >
              {b.nome.split(' ')[0]}
            </button>
          ))}
        </div>
      )}

      {filtro === 'todos' ? (
        <TodosView
          cicloLabel={cicloLabel}
          meta={meta}
          faturamentoExibido={faturamentoExibido}
          progressoColetivo={progressoColetivo}
          progressoColetivoBronze={progressoColetivoBronze}
          progressoColetivoPrata={progressoColetivoPrata}
          rankingBarbeiros={rankingBarbeiros}
          rankingRecepcionistas={rankingRecepcionistas}
          modoAtual={modoAtual}
          campanha={campanha}
          pontosMap={pontosMap}
          pontosHojePorBarbeiro={pontosHojePorBarbeiro}
          rankingPontosBarb={rankingPontosBarb}
          rankingPontosRecep={rankingPontosRecep}
          mes={mes}
          ano={ano}
          diaAtual={diaAtual}
          diasRestantes={diasRestantes}
          diasUteisCorridos={diasUteisCorridos}
          diasUteisRestantes={diasUteisRestantes}
          diasTrabalhoPadrao={diasTrabalhoPadrao}
          diasCorridosCiclo={diasCorridosCiclo}
          totalDiasCiclo={totalDiasCiclo}
          faturamentoEditSlot={faturamentoEditSlot}
          mostrarTicketMedio={mostrarTicketMedio}
          mostrarFaturamentoGeral={mostrarFaturamentoGeral}
          modoMeta={modoMeta}
          baseMeta={baseMeta}
          historicoBarbearia={historicoBarbearia}
          faturamentoMesAnterior={faturamentoMesAnterior}
          comparativo={comparativo}
          projecao={projecao}
          premiacao={premiacao}
        />
      ) : barbeiroSel ? (
        <BarbeiroView
          barbeiro={barbeiroSel}
          posicao={
            barbeiroSel.tipo === 'recepcionista'
              ? rankingRecepcionistas.findIndex(b => b.id === barbeiroSel.id) + 1
              : rankingBarbeiros.findIndex(b => b.id === barbeiroSel.id) + 1
          }
          modoAtual={modoAtual}
          campanha={campanha}
          pontosMap={pontosMap}
          rankingPontosBarb={rankingPontosBarb}
          rankingPontosRecep={rankingPontosRecep}
          isAutonomo={isAutonomo}
          cicloLabel={cicloLabel}
          mes={mes}
          comissaoMesAnterior={
            isAutonomo
              ? comissaoMesAnterior
              : (historicoPorBarbeiro[barbeiroSel.id]?.[historicoPorBarbeiro[barbeiroSel.id].length - 2]?.comissao ?? 0)
          }
          historicoMeses={
            isAutonomo
              ? historicoMeses
              : (historicoPorBarbeiro[barbeiroSel.id] ?? [])
          }
          mostrarTicketMedio={mostrarTicketMedio}
          comparativo={comparativo}
          escopoComparativo={comparativo.porBarbeiro[barbeiroSel.id] ?? null}
        />
      ) : null}

      <OfertaAppsCard onde="barbermeta" tema="bm" />

      <ComunidadeCard />
    </main>
  )
}

// ── Todos view ───────────────────────────────────────────────────────────────

interface TodosProps {
  cicloLabel: string
  meta: MetaSimples | null
  faturamentoExibido: number
  progressoColetivo: number
  progressoColetivoBronze: number
  progressoColetivoPrata: number
  rankingBarbeiros: BarbeiroRow[]
  rankingRecepcionistas: BarbeiroRow[]
  modoAtual: ModoPontos
  campanha: CampanhaComDetalhes | null
  pontosMap: Record<string, number>
  pontosHojePorBarbeiro: Record<string, number>
  rankingPontosBarb: { id: string; pts: number }[]
  rankingPontosRecep: { id: string; pts: number }[]
  mes: number
  ano: number
  diaAtual: number
  diasRestantes: number
  diasUteisCorridos: number
  diasUteisRestantes: number
  diasTrabalhoPadrao: number | null
  diasCorridosCiclo: number
  totalDiasCiclo: number
  faturamentoEditSlot: React.ReactNode
  mostrarTicketMedio: boolean
  mostrarFaturamentoGeral: boolean
  modoMeta: 'faturamento' | 'comissao' | 'ambos'
  baseMeta: 'faturamento' | 'comissao'
  historicoBarbearia: { mes: number; ano: number; comissao: number; atendimentos: number; label: string }[]
  faturamentoMesAnterior: number
  comparativo: ComparativoPeriodoDados
  projecao: ProjecaoDoCiclo | null
  premiacao: PremiacaoResumo
}

function TodosView({
  cicloLabel,
  meta,
  faturamentoExibido,
  progressoColetivo,
  progressoColetivoBronze,
  progressoColetivoPrata,
  rankingBarbeiros,
  rankingRecepcionistas,
  modoAtual,
  campanha,
  pontosMap,
  pontosHojePorBarbeiro,
  rankingPontosBarb,
  rankingPontosRecep,
  mes,
  ano,
  diaAtual: _diaAtual,
  diasRestantes,
  diasUteisCorridos,
  diasUteisRestantes,
  diasTrabalhoPadrao,
  diasCorridosCiclo,
  totalDiasCiclo,
  faturamentoEditSlot,
  mostrarTicketMedio,
  mostrarFaturamentoGeral,
  modoMeta,
  baseMeta,
  historicoBarbearia,
  faturamentoMesAnterior,
  comparativo,
  projecao,
  premiacao,
}: TodosProps) {
  // Comparativo por barbeiro pros cards do ranking. Nada é calculado aqui: o
  // `comparativo` já vem do servidor com `porBarbeiro` pronto, fatiado pela
  // régua única de `lib/mesmoPeriodo.ts`. Isto só distribui.
  //
  // `haCicloAnterior` sai dos próprios barbeiros, e não de `coletivo.anterior`,
  // porque o coletivo é ZERADO quando "Mostrar faturamento geral" está
  // desligado — usá-lo faria a linha sumir de todos os cards por causa de um
  // toggle que não tem nada a ver com histórico individual.
  const haCicloAnterior = useMemo(
    () => Object.values(comparativo.porBarbeiro).some((e) => e.anterior > 0),
    [comparativo.porBarbeiro],
  )
  const projDoCard = (id: string) => projecao?.porBarbeiro[id] ?? null
  const cmpDoCard = (id: string) => ({
    escopo: comparativo.porBarbeiro[id] ?? null,
    labelAnterior: comparativo.labelAnterior,
    parcial: comparativo.parcial,
    haCicloAnterior,
  })

  const falta = meta ? meta.meta_coletiva - faturamentoExibido : 0
  // Ritmo coletivo com base nos dias de trabalho padrão da barbearia (ou dias
  // úteis do ciclo, se não configurado). A meta coletiva em R$ não muda.
  const ritmoColet = calcularRitmo({
    comissao: faturamentoExibido,
    metaFoco: meta?.meta_coletiva ?? 0,
    diasCorridosCiclo,
    totalDiasCiclo,
    diasTrabalhoMes: diasTrabalhoPadrao,
    diasUteisCorridos,
    diasUteisRestantes,
  })
  const necesarioPorDia = ritmoColet.necessarioPorDia
  const ritmoColetivo = ritmoColet.ritmoAtual
  const ritmoOk = ritmoColet.ritmoOk
  const unidadeDiaColet = ritmoColet.usaDiasTrabalho ? 'dia de trabalho' : 'dia'
  const diasRestantesColet = Math.round(ritmoColet.baseRestantes)

  // Prêmio por barbeiro vem pronto de calcularPremiacao — a MESMA função do
  // bloco de premiação do dono e da tela do barbeiro. O card só exibe.
  const premioPorBarbeiro = new Map(premiacao.barbeiros.map(p => [p.barbeiroId, p]))
  const campanhaAtiva = campanha != null && campanha.ativo !== false

  // Tiers da meta coletiva (só quando bronze/prata também foram configurados;
  // caso contrário cai no display legado de 1 barra)
  const tiersColetivos = meta ? [
    { id: 'bronze' as const, label: 'Bronze', emoji: '🥉', valor: meta.meta_coletiva_bronze ?? 0 },
    { id: 'prata'  as const, label: 'Prata',  emoji: '🥈', valor: meta.meta_coletiva_prata  ?? 0 },
    { id: 'ouro'   as const, label: 'Ouro',   emoji: '🏆', valor: meta.meta_coletiva },
  ].filter(t => t.valor > 0) : []
  const temTiers = tiersColetivos.length > 1
  const tiersHit = tiersColetivos.filter(t => faturamentoExibido >= t.valor)
  const tierAtingido = tiersHit.length > 0 ? tiersHit[tiersHit.length - 1] : null
  const proximoTier = tiersColetivos.find(t => faturamentoExibido < t.valor)

  return (
    <div className="space-y-6">
      {/* Hero: Meta Coletiva */}
      {meta ? (
        <div className="card p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-serif text-xl text-text">Meta Coletiva</h2>
              <p className="text-text-muted text-sm font-sans mt-0.5">{cicloLabel}</p>
            </div>
            {meta.premio_coletivo && (
              <p className="text-text-muted text-xs font-sans border border-border rounded-xl px-3 py-1.5">
                🏆 {meta.premio_coletivo}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-8">
            {/* 3 aneis concentricos: Bronze / Prata / Ouro */}
            <div className="shrink-0">
              {temTiers ? (
                <RingsProgress
                  pctBronze={progressoColetivoBronze}
                  pctPrata={progressoColetivoPrata}
                  pctOuro={progressoColetivo}
                  size={210}
                />
              ) : (
                <CircularProgress
                  pct={progressoColetivo}
                  size={210}
                  strokeWidth={18}
                  centerLabel={`${progressoColetivo}%`}
                  centerSub={mostrarFaturamentoGeral ? `de ${formatBRL(meta.meta_coletiva)}` : 'da meta'}
                />
              )}
            </div>

            {/* Right panel */}
            <div className="flex-1 w-full space-y-5">
              <div>
                {mostrarFaturamentoGeral ? (
                  <>
                    {/* Meta Coletiva mede o FATURAMENTO da barbearia (o dono
                        digita "Faturamento acumulado" nas Metas). Comissão é
                        conceito por barbeiro — não entra aqui. */}
                    <p className="text-text-muted text-xs font-sans mb-1">Faturamento no mês</p>
                    <p className="font-serif text-4xl text-text">{formatBRL(faturamentoExibido)}</p>
                    {falta > 0 && (
                      <p className="text-text-muted text-sm font-sans mt-1">
                        faltam <span className="text-text font-semibold">{formatBRL(falta)}</span>
                      </p>
                    )}
                    {temTiers && (
                      <p className="text-text-muted text-xs font-sans mt-2">
                        {tierAtingido
                          ? `${tierAtingido.emoji} ${tierAtingido.label} atingido`
                          : 'Nenhum tier atingido ainda'}
                        {proximoTier && (
                          <> · Faltam <span className="text-text font-semibold">{formatBRL(proximoTier.valor - faturamentoExibido)}</span> pra {proximoTier.emoji} {proximoTier.label}</>
                        )}
                        {!proximoTier && tierAtingido && ' · 🎉 Equipe arrasou!'}
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-text-muted text-xs font-sans mb-1">Progresso do mês</p>
                    <p className="font-serif text-4xl text-text">{progressoColetivo}%</p>
                    <p className="text-text-muted text-xs font-sans mt-2">Faturamento geral oculto nas configurações.</p>
                  </>
                )}
              </div>

              <a
                href="/dashboard/lancamento-diario"
                className="inline-flex items-center gap-1.5 text-text-muted text-xs font-sans hover:text-primary transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                Editar em Lançamento diário →
              </a>

              {/* Countdown — mostra ritmo R$/dia, então esconde quando faturamento geral está off */}
              {mostrarFaturamentoGeral && diasRestantesColet > 0 && falta > 0 && (
                <div className={`rounded-2xl border p-4 ${ritmoOk ? 'border-green-500/30 bg-green-500/5' : 'border-amber-500/30 bg-amber-500/5'}`}>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-text-muted text-xs font-sans">
                      <span className="text-text font-semibold">{diasRestantesColet}</span>{' '}
                      {ritmoColet.usaDiasTrabalho
                        ? `${diasRestantesColet === 1 ? 'dia de trabalho' : 'dias de trabalho'} restantes`
                        : `${diasRestantesColet === 1 ? 'dia útil restante' : 'dias úteis restantes'}`}
                    </p>
                    <p className={`text-xs font-sans font-semibold ${ritmoOk ? 'text-green-400' : 'text-amber-400'}`}>
                      {ritmoOk ? '✅ No ritmo' : '⚠️ Acelerar'}
                    </p>
                  </div>
                  <div className="flex justify-between gap-4">
                    <div>
                      <p className="text-text-muted text-xs font-sans">Necessário/{unidadeDiaColet}</p>
                      <p className={`font-serif text-2xl ${ritmoOk ? 'text-green-400' : 'text-amber-400'}`}>
                        {formatBRL(necesarioPorDia)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-text-muted text-xs font-sans">Ritmo atual</p>
                      <p className={`font-serif text-2xl ${ritmoOk ? 'text-green-400' : 'text-amber-400'}`}>
                        {formatBRL(ritmoColetivo)}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {progressoColetivo >= 100 && (
                <p className="text-green-400 text-sm font-sans font-semibold text-center">
                  🎉 Meta coletiva atingida!
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="card p-6 text-center">
          <p className="text-text-muted font-sans text-sm">
            Nenhuma meta configurada para {cicloLabel}.{' '}
            <span className="text-primary">Configure as metas →</span>
          </p>
        </div>
      )}

      {/* Métricas da barbearia inteira (qualquer modalidade, modo metas).
          Comparativo + histórico + ticket coletivo são todos em R$ — somem
          quando o faturamento geral está oculto. */}
      {/* Comparativo com o MESMO PONTO do ciclo anterior — logo depois do card
          de dias restantes/ritmo, porque responde a mesma pergunta ("dá tempo?")
          por outro ângulo: não contra a meta, contra o próprio mês passado. */}
      {modoAtual !== 'pontos' && mostrarFaturamentoGeral && (
        <ComparativoPeriodo
          escopo={comparativo.coletivo}
          labelAnterior={comparativo.labelAnterior}
          diasDecorridos={comparativo.diasDecorridos}
          parcial={comparativo.parcial}
          baseDecorridos={ritmoColet.baseDecorridos}
          unidadeDia={unidadeDiaColet}
          ritmoAtual={ritmoColetivo}
        />
      )}

      {/* Projeção de fechamento da casa. Segue o mesmo toggle do faturamento
          geral: se o dono escondeu o R$ da casa, a projeção dela também some —
          senão o número escondido voltaria pela porta dos fundos. */}
      {projecao && mostrarFaturamentoGeral && projecao.casa.esperado > 0 && (
        <ProjecaoFechamento
          projecao={projecao.casa as ProjecaoCasa}
          cicloLabel={cicloLabel}
          labelAnterior={comparativo.labelAnterior}
        />
      )}
      {modoAtual !== 'pontos' && mostrarFaturamentoGeral && (
        <ComparativoMesAnterior
          comissaoAtual={faturamentoExibido}
          // MESMO PERÍODO, não o mês fechado inteiro: comparar o ciclo em
          // andamento com um mês que já acabou fazia a barbearia parecer em
          // queda todo início de mês. Mesma régua da reunião.
          comissaoMesAnterior={comparativo.coletivo.anterior}
          mesAtual={mes}
          variant="dark"
          escopo="coletivo"
          labelPeriodoAnterior={
            comparativo.parcial
              ? `${comparativo.labelAnterior} até o dia ${comparativo.diasDecorridos}`
              : historicoBarbearia[historicoBarbearia.length - 2]?.label
          }
          labelPeriodoAtual={`Esse ${cicloLabel.includes('—') ? 'ciclo' : 'mês'} até agora`}
        />
      )}
      {modoAtual !== 'pontos' && historicoBarbearia.length > 0 && (
        <HistoricoMeses historico={historicoBarbearia} variant="dark" escopo="coletivo" />
      )}
      {modoAtual !== 'pontos' && mostrarTicketMedio && historicoBarbearia.length > 0 && (
        <TicketMedio historico={historicoBarbearia} variant="dark" escopo="coletivo" />
      )}

      {/* Rankings: comissão e pontos são sempre EXIBIDOS EM SEÇÕES SEPARADAS,
          mesmo no modo 'ambos' — pra não misturar métricas no mesmo card.
            - modo 'metas'  → só Comissão (lista única ordenada por comissão)
            - modo 'pontos' → só Pontos  (com divisão qualificados/abaixo)
            - modo 'ambos'  → Comissão  +  Pontos (uma seção depois da outra)
          Recepcionistas: sempre só Pontos (não participam de meta de comissão). */}
      {rankingBarbeiros.length > 0 && modoAtual !== 'pontos' && (
        <section>
          <h2 className="font-serif text-xl text-text mb-4">
            💰 Barbeiros — {nomeValor(modoMeta, baseMeta)} <span className="text-text-muted text-base font-sans">— {cicloLabel}</span>
          </h2>
          <div className="space-y-3">
            {rankingBarbeiros.map((barbeiro, idx) => (
              <CardRanking
                key={barbeiro.id}
                barbeiro={barbeiro}
                posicao={idx + 1}
                premio={premioPorBarbeiro.get(barbeiro.id) ?? null}
                pontos={pontosMap[barbeiro.id] ?? 0}
                pontosHoje={pontosHojePorBarbeiro[barbeiro.id] ?? 0}
                minPontos={campanha?.min_pontos ?? 0}
                temCampanha={campanhaAtiva}
                modoAtual={modoAtual}
                comparativo={cmpDoCard(barbeiro.id)}
                projecao={projDoCard(barbeiro.id)}
                vista="comissao"
              />
            ))}
          </div>
        </section>
      )}

      {rankingBarbeiros.length > 0 && modoAtual !== 'metas' && campanha && (() => {
        const min = campanha.min_pontos
        const ordPorPontos = [...rankingBarbeiros].sort(
          (a, b) => (pontosMap[b.id] ?? 0) - (pontosMap[a.id] ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'),
        )
        const qualificados = ordPorPontos.filter(b => (pontosMap[b.id] ?? 0) >= min)
        const abaixoMin = ordPorPontos.filter(b => (pontosMap[b.id] ?? 0) < min)
        return (
          <>
            {qualificados.length > 0 && (
              <section>
                <h2 className="font-serif text-xl text-text mb-4">
                  🏆 Barbeiros — Pontos · Qualificados <span className="text-text-muted text-base font-sans">— {cicloLabel}</span>
                </h2>
                <div className="space-y-3">
                  {qualificados.map((barbeiro, idx) => (
                    <CardRanking
                      key={barbeiro.id}
                      barbeiro={barbeiro}
                      posicao={idx + 1}
                      premio={premioPorBarbeiro.get(barbeiro.id) ?? null}
                      pontos={pontosMap[barbeiro.id] ?? 0}
                      pontosHoje={pontosHojePorBarbeiro[barbeiro.id] ?? 0}
                      minPontos={campanha.min_pontos}
                      temCampanha={campanhaAtiva}
                      modoAtual={modoAtual}
                      comparativo={cmpDoCard(barbeiro.id)}
                      projecao={projDoCard(barbeiro.id)}
                      vista="pontos"
                    />
                  ))}
                </div>
              </section>
            )}
            {abaixoMin.length > 0 && (
              <section>
                <h2 className="font-serif text-xl text-text mb-4">
                  {qualificados.length === 0
                    ? <>🏆 Barbeiros — Ranking de Pontos <span className="text-text-muted text-base font-sans">— {cicloLabel}</span></>
                    : <>⏳ Barbeiros — em busca do mínimo de pontos</>}
                </h2>
                <div className="space-y-3">
                  {abaixoMin.map((barbeiro, idx) => (
                    <CardRanking
                      key={barbeiro.id}
                      barbeiro={barbeiro}
                      posicao={qualificados.length + idx + 1}
                      premio={premioPorBarbeiro.get(barbeiro.id) ?? null}
                      pontos={pontosMap[barbeiro.id] ?? 0}
                      pontosHoje={pontosHojePorBarbeiro[barbeiro.id] ?? 0}
                      minPontos={campanha.min_pontos}
                      temCampanha={campanhaAtiva}
                      modoAtual={modoAtual}
                      comparativo={cmpDoCard(barbeiro.id)}
                      projecao={projDoCard(barbeiro.id)}
                      vista="pontos"
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )
      })()}

      {/* Recepcionistas — só seção de Pontos. Eles não participam de metas
          de comissão (só pontuam na campanha). */}
      {rankingRecepcionistas.length > 0 && modoAtual !== 'metas' && campanha && (() => {
        const minRecep = campanha.min_pontos_recep
        const ordPorPontos = [...rankingRecepcionistas].sort(
          (a, b) => (pontosMap[b.id] ?? 0) - (pontosMap[a.id] ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'),
        )
        const qualificados = ordPorPontos.filter(b => (pontosMap[b.id] ?? 0) >= minRecep)
        const abaixoMin = ordPorPontos.filter(b => (pontosMap[b.id] ?? 0) < minRecep)
        return (
          <>
            {qualificados.length > 0 && (
              <section>
                <h2 className="font-serif text-xl text-text mb-4">
                  🏆 Recepcionistas — Pontos · Qualificados
                </h2>
                <div className="space-y-3">
                  {qualificados.map((barbeiro, idx) => (
                    <CardRanking
                      key={barbeiro.id}
                      barbeiro={barbeiro}
                      posicao={idx + 1}
                      premio={premioPorBarbeiro.get(barbeiro.id) ?? null}
                      pontos={pontosMap[barbeiro.id] ?? 0}
                      pontosHoje={pontosHojePorBarbeiro[barbeiro.id] ?? 0}
                      minPontos={campanha.min_pontos_recep}
                      temCampanha={campanhaAtiva}
                      modoAtual={modoAtual}
                      comparativo={cmpDoCard(barbeiro.id)}
                      projecao={projDoCard(barbeiro.id)}
                      vista="pontos"
                      isRecep
                    />
                  ))}
                </div>
              </section>
            )}
            {abaixoMin.length > 0 && (
              <section>
                <h2 className="font-serif text-xl text-text mb-4">
                  {qualificados.length === 0
                    ? '🏆 Recepcionistas — Ranking de Pontos'
                    : '⏳ Recepcionistas — em busca do mínimo de pontos'}
                </h2>
                <div className="space-y-3">
                  {abaixoMin.map((barbeiro, idx) => (
                    <CardRanking
                      key={barbeiro.id}
                      barbeiro={barbeiro}
                      posicao={qualificados.length + idx + 1}
                      premio={premioPorBarbeiro.get(barbeiro.id) ?? null}
                      pontos={pontosMap[barbeiro.id] ?? 0}
                      pontosHoje={pontosHojePorBarbeiro[barbeiro.id] ?? 0}
                      minPontos={campanha.min_pontos_recep}
                      temCampanha={campanhaAtiva}
                      modoAtual={modoAtual}
                      comparativo={cmpDoCard(barbeiro.id)}
                      projecao={projDoCard(barbeiro.id)}
                      vista="pontos"
                      isRecep
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )
      })()}

      {rankingBarbeiros.length === 0 && rankingRecepcionistas.length === 0 && (
        <div className="card-light p-8 text-center">
          <p className="text-on-cream-muted font-sans text-sm">
            Nenhum colaborador cadastrado. Use &ldquo;+ Barbeiro&rdquo; no menu lateral para começar.
          </p>
        </div>
      )}
    </div>
  )
}

// ── Individual barbeiro view ──────────────────────────────────────────────────

interface BarbeiroViewProps {
  barbeiro: BarbeiroRow
  posicao: number
  modoAtual: ModoPontos
  campanha: CampanhaComDetalhes | null
  pontosMap: Record<string, number>
  rankingPontosBarb: { id: string; pts: number }[]
  rankingPontosRecep: { id: string; pts: number }[]
  isAutonomo: boolean
  cicloLabel: string
  mes: number
  comissaoMesAnterior: number
  historicoMeses: { mes: number; ano: number; comissao: number; atendimentos: number; label: string }[]
  mostrarTicketMedio: boolean
  comparativo: ComparativoPeriodoDados
  escopoComparativo: EscopoComparativo | null
}

function BarbeiroView({ barbeiro, posicao, modoAtual, campanha, pontosMap, rankingPontosBarb, rankingPontosRecep, isAutonomo, cicloLabel, mes, comissaoMesAnterior, historicoMeses, mostrarTicketMedio, comparativo, escopoComparativo }: BarbeiroViewProps) {
  const tier = barbeiro.metaInd
    ? calcTier(barbeiro.comissao, barbeiro.metaInd.bronze_comm, barbeiro.metaInd.prata_comm, barbeiro.metaInd.ouro_comm)
    : null

  const isRecep = barbeiro.tipo === 'recepcionista'
  const pts = pontosMap[barbeiro.id] ?? 0
  const rp = isRecep ? rankingPontosRecep : rankingPontosBarb
  const posicaoPts = rp.findIndex(r => r.id === barbeiro.id)
  const minPts = isRecep ? (campanha?.min_pontos_recep ?? 400) : (campanha?.min_pontos ?? 0)
  const qualificado = campanha ? pts >= minPts : false

  return (
    <div className="space-y-6">
      {/* Hero card */}
      <div className="card p-6">
        <div className="flex items-center gap-6">
          <div
            className={`w-24 h-24 rounded-full shrink-0 border-4 overflow-hidden flex items-center justify-center bg-surface-2 font-serif text-4xl text-text-muted ${tierBorderClass(tier)}`}
            style={{ boxShadow: tierGlowClass(tier) }}
          >
            {barbeiro.foto_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={barbeiro.foto_url} alt={barbeiro.nome} className="w-full h-full object-cover" />
            ) : barbeiro.nome[0]}
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-text-muted text-xs font-sans">
              {isAutonomo ? `Minha meta de ${cicloLabel}` : `#${posicao} no ranking`}
            </p>
            <h2 className="font-serif text-2xl text-text mt-0.5">{barbeiro.nome}</h2>
            {modoAtual !== 'pontos' && (
              <p className="font-serif text-3xl mt-1 text-text">{formatBRL(barbeiro.comissao)}</p>
            )}
            {modoAtual === 'pontos' && (
              <p className="font-serif text-3xl mt-1 text-text">{pts} pts</p>
            )}
            <div className="flex items-center gap-3 mt-2 flex-wrap">
              {tier && (
                <span className={`text-sm font-sans font-semibold ${TIER_CONFIG[tier].textClass}`}>
                  ★ {TIER_CONFIG[tier].label}
                </span>
              )}
              {modoAtual !== 'metas' && campanha && (
                <span className={`text-xs font-sans font-semibold px-2 py-0.5 rounded-full
                  ${qualificado ? 'bg-primary/10 text-primary' : 'bg-surface-2 text-text-muted'}`}>
                  🏅 {pts} pts{posicaoPts >= 0 && qualificado ? ` · #${posicaoPts + 1}` : ''}
                </span>
              )}
              <EditarBarbeiroModal barbeiro={barbeiro} />
            </div>
            <div className="flex items-center gap-2 mt-1">
              <p className="text-text-muted text-xs font-sans">/b/{barbeiro.link_codigo}</p>
              <CopiarLinkBtn codigo={barbeiro.link_codigo} />
            </div>
          </div>
        </div>
      </div>

      {/* Comparativo com o mesmo ponto do ciclo anterior — o filtro de barbeiro
          troca a view inteira, então esta seção já reflete quem está
          selecionado: o escopo vem calculado por barbeiro no servidor. */}
      {modoAtual !== 'pontos' && escopoComparativo && (
        <ComparativoPeriodo
          escopo={escopoComparativo}
          labelAnterior={comparativo.labelAnterior}
          diasDecorridos={comparativo.diasDecorridos}
          parcial={comparativo.parcial}
          // Aqui a base é o dia corrido do ciclo: a tela do barbeiro não mostra
          // "Ritmo atual" por dia de trabalho, então não há com o que conflitar.
          baseDecorridos={comparativo.diasDecorridos}
          unidadeDia="dia"
          ritmoAtual={comparativo.diasDecorridos > 0 ? escopoComparativo.atual / comparativo.diasDecorridos : 0}
        />
      )}

      {/* Comparativo mês anterior (qualquer modalidade, modo metas) */}
      {modoAtual !== 'pontos' && (
        <ComparativoMesAnterior
          comissaoAtual={barbeiro.comissao}
          // MESMO PERÍODO, não o mês fechado inteiro (mesma correção da visão
          // coletiva). Sem escopo calculado, cai no valor antigo.
          comissaoMesAnterior={escopoComparativo ? escopoComparativo.anterior : comissaoMesAnterior}
          mesAtual={mes}
          variant="dark"
          labelPeriodoAnterior={
            comparativo.parcial
              ? `${comparativo.labelAnterior} até o dia ${comparativo.diasDecorridos}`
              : historicoMeses[historicoMeses.length - 2]?.label
          }
          labelPeriodoAtual={`Esse ${cicloLabel.includes('—') ? 'ciclo' : 'mês'} até agora`}
        />
      )}

      {/* Histórico 4 meses (qualquer modalidade, modo metas) */}
      {modoAtual !== 'pontos' && historicoMeses.length > 0 && (
        <HistoricoMeses historico={historicoMeses} variant="dark" />
      )}

      {/* Ticket médio (qualquer modalidade, modo metas) */}
      {modoAtual !== 'pontos' && mostrarTicketMedio && historicoMeses.length > 0 && (
        <TicketMedio historico={historicoMeses} variant="dark" />
      )}

      {/* Progress rings */}
      {barbeiro.metaInd && modoAtual !== 'pontos' && (
        <div className="card p-6">
          <h3 className="font-serif text-lg text-text mb-5 text-center">
            {isAutonomo ? `Minha meta de ${cicloLabel}` : 'Progresso nas metas'}
          </h3>
          <div className="flex justify-center gap-6 flex-wrap">
            {(['bronze', 'prata', 'ouro'] as const).map(t => {
              const commKey = `${t}_comm` as 'bronze_comm' | 'prata_comm' | 'ouro_comm'
              const premioKey = `${t}_premio` as 'bronze_premio' | 'prata_premio' | 'ouro_premio'
              const metaVal = barbeiro.metaInd![commKey]
              const premio = barbeiro.metaInd![premioKey]
              if (!metaVal || metaVal <= 0) return null
              const pct = calcProgresso(barbeiro.comissao, metaVal)
              return (
                <div key={t} className="flex flex-col items-center gap-2">
                  <CircularProgress
                    pct={pct}
                    size={130}
                    strokeWidth={11}
                    centerLabel={`${pct}%`}
                    centerSub={formatBRL(metaVal)}
                  />
                  <p className={`text-sm font-sans font-semibold ${TIER_CONFIG[t].textClass}`}>
                    {TIER_CONFIG[t].label}
                  </p>
                  {premio && <p className="text-text-muted text-xs font-sans text-center">🏆 {premio}</p>}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
