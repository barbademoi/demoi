/**
 * BARBERMETA 2.0 · os números das telas do dono, lidos do banco.
 *
 * Tudo sai das MESMAS tabelas e das MESMAS funções do painel 1.0
 * (carregarBaseDoCiclo, carregarGamificacao, carregarProjecao,
 * montarComparativoPeriodo), para os dois logins verem o mesmo número. As
 * contas novas (ritmo do dia, curvas, sequência) estão em ./numeros.
 *
 * Nada aqui escreve no banco.
 */
import { cicloAtual, hojeBrasil, type Ciclo } from '@/lib/ciclo'
import { carregarBaseDoCiclo, carregarGamificacao } from '@/lib/premios/servidor'
import { carregarProjecao } from '@/lib/projecao/servidor'
import { montarComparativoPeriodo } from '@/lib/comparativoPeriodo'
import { buscarHistoricoBarbearia, buscarHistoricoMesesPorBarbeiros, type HistoricoMes } from '@/lib/historicoMeses'
import { calendarioDoPeriodo } from '@/lib/operacao/calendario'
import { lerExcecoesCalendario } from '@/lib/operacao/excecoes'
import { valorBase, type BaseMeta, type ModoMeta } from '@/lib/modoMeta'
import type { MetaIndividual, Lancamento } from '@/types/database'
import {
  situacaoFaixa, porDia, diasDeTrabalho, curvaAcumulada, somarCurvas, escalarCurva,
  retaDaMeta, sequenciaNoRitmo, ritmoAteHoje, diasDoBarbeiro,
  type SituacaoFaixa, type DiaCiclo, type NomeFaixa,
} from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface Calendario {
  dias: DiaCiclo[]
  indiceHoje: number
  hojeIso: string
  lancouHoje: boolean
  trabalho: { total: number; feitos: number; restantes: number }
}

export interface ProjecaoResumo {
  esperado: number
  conservador: number | null
  otimista: number | null
  confianca: 'alta' | 'media' | 'baixa'
  cicloFechado: boolean
}

export interface BarbeiroPainel {
  id: string
  nome: string
  foto: string | null
  codigo: string
  /** Valor-base (o que o ranking e a meta usam: comissão ou faturamento). */
  valor: number
  faturamento: number | null
  comissao: number | null
  atendimentos: number
  situacao: SituacaoFaixa
  trabalho: { total: number; feitos: number; restantes: number }
  /** Por dia de trabalho que resta, para a próxima faixa. */
  porDia: number
  /** Acumulado contra o ritmo da 1ª faixa (razao < 1 = atrás). */
  ritmo: { esperado: number; razao: number }
  projecao: ProjecaoResumo | null
  /** Mesmo ponto do ciclo anterior (para "evolução"). */
  anterior: number
  /** Entrou hoje (só se houve lançamento hoje). */
  hoje: number
  curva: number[]
  fotos: boolean[]
  /** Reta da próxima faixa (ou da maior, se bateu tudo), o ciclo inteiro. */
  reta: number[]
  sequencia: number
  pontos: number
  historico: HistoricoMes[]
}

export interface PainelDono {
  barbearia: { id: string; nome: string; logoUrl: string | null }
  ciclo: { label: string; mes: number; ano: number; inicioIso: string; fimIso: string }
  calendario: Calendario
  modo: {
    modoMeta: ModoMeta
    base: BaseMeta
    rotuloBase: 'comissão' | 'faturamento'
    mostrarFaturamentoGeral: boolean
    mostrarTicket: boolean
  }
  casa: {
    valor: number
    /** De onde veio o valor: o faturamento da casa lançado, ou a soma da equipe. */
    fonte: 'faturamento' | 'equipe'
    situacao: SituacaoFaixa
    porDia: number
    projecao: (ProjecaoResumo & { totalAnterior: number }) | null
    anterior: number
    labelAnterior: string
    curva: number[]
    curvaMedida: boolean
    reta: number[]
    alvoReta: { nome: NomeFaixa; alvo: number } | null
    hoje: number
    atendimentos: number
    ultimoLancamento: string | null
  }
  equipe: BarbeiroPainel[]
  campanha: {
    ativa: boolean
    quemLanca: string | null
    minPontos: number
    ranking: { id: string; nome: string; pontos: number }[]
  } | null
  /** Prêmio já garantido somado (o que a casa vai pagar até agora). */
  premiacao: { jaGarantido: number } | null
}

function resumoProjecao(p: { esperado: number; faixa: { conservador: number; otimista: number } | null; confianca: 'alta' | 'media' | 'baixa'; cicloFechado: boolean; temProjecao: boolean } | null | undefined): ProjecaoResumo | null {
  if (!p || !p.temProjecao) return null
  return {
    esperado: p.esperado,
    conservador: p.faixa?.conservador ?? null,
    otimista: p.faixa?.otimista ?? null,
    confianca: p.confianca,
    cicloFechado: p.cicloFechado,
  }
}

function isoDe(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Calendário do ciclo (dias de trabalho) e a posição de hoje nele. */
export function montarCalendario(
  ciclo: Ciclo,
  hoje: Date,
  operacao: { diasTrabalhados: { dia: string; ativo: boolean }[] | null; fechadosManuais: string[]; abertosManuais: string[] },
  lancouHoje: boolean,
): Calendario {
  const dias = calendarioDoPeriodo(ciclo.inicioIso, ciclo.fimIso, operacao).map((d) => ({ iso: d.data, aberto: d.aberto }))
  const hojeIso = isoDe(hoje)
  const indiceHoje = dias.findIndex((d) => d.iso === hojeIso)
  return { dias, indiceHoje, hojeIso, lancouHoje, trabalho: diasDeTrabalho(dias, indiceHoje, lancouHoje) }
}

/** Fotos diárias do ciclo: barbeiro → (dia → acumulado). */
export async function lerFotos(db: Db, barbeariaId: string, ids: string[], ciclo: Ciclo): Promise<Map<string, Map<string, number>>> {
  const fotos = new Map<string, Map<string, number>>()
  for (const id of ids) fotos.set(id, new Map())
  if (ids.length === 0) return fotos
  const { data } = await db
    .from('lancamentos_diarios')
    .select('barbeiro_id, data, valor')
    .eq('barbearia_id', barbeariaId)
    .in('barbeiro_id', ids)
    .gte('data', ciclo.inicioIso)
    .lte('data', ciclo.fimIso)
  for (const r of (data ?? []) as { barbeiro_id: string; data: string; valor: number | string | null }[]) {
    const v = Number(r.valor) || 0
    if (v > 0) fotos.get(r.barbeiro_id)?.set(String(r.data).slice(0, 10), v)
  }
  return fotos
}

export interface BarbeariaPainel {
  id: string; nome: string; logo_url: string | null; dia_fechamento: number | null
  mostrar_ticket_medio: boolean | null; mostrar_faturamento_geral: boolean | null
  dias_trabalho_padrao: number | null; dias_trabalhados: { dia: string; ativo: boolean }[] | null
  modo_meta: ModoMeta | null; base_meta: BaseMeta | null
}

type UsuarioBarbearia = {
  barbearia_id: string
  barbearias: BarbeariaPainel | null
}

export async function lerBarbeariaDoUsuario(db: Db, userId: string): Promise<UsuarioBarbearia['barbearias']> {
  const { data } = await db
    .from('usuarios')
    .select('barbearia_id, barbearias(id, nome, logo_url, dia_fechamento, mostrar_ticket_medio, mostrar_faturamento_geral, dias_trabalho_padrao, dias_trabalhados, modo_meta, base_meta)')
    .eq('id', userId)
    .maybeSingle()
  return ((data as UsuarioBarbearia | null)?.barbearias) ?? null
}

const COLUNAS_BARBEARIA = 'id, nome, logo_url, dia_fechamento, mostrar_ticket_medio, mostrar_faturamento_geral, dias_trabalho_padrao, dias_trabalhados, modo_meta, base_meta'

/** A mesma linha de lerBarbeariaDoUsuario, pelo id (Modo TV, agendador). */
export async function lerBarbeariaPorId(db: Db, barbeariaId: string): Promise<BarbeariaPainel | null> {
  const { data } = await db.from('barbearias').select(COLUNAS_BARBEARIA).eq('id', barbeariaId).maybeSingle()
  return (data as BarbeariaPainel | null) ?? null
}

/** Tudo o que a tela Hoje e a Equipe precisam, do ciclo corrente. */
export async function carregarPainelDono(db: Db, userId: string): Promise<PainelDono | null> {
  const b = await lerBarbeariaDoUsuario(db, userId)
  if (!b) return null
  return carregarPainelDaBarbearia(db, b)
}

/**
 * O painel a partir da linha da barbearia. Com o cliente do dono, vale o RLS;
 * com o cliente de serviço (TV, agendador), quem chama já conferiu o acesso.
 */
export async function carregarPainelDaBarbearia(db: Db, b: BarbeariaPainel, hojeFixo?: Date): Promise<PainelDono> {
  const hoje = hojeFixo ?? hojeBrasil()
  const diaFechamento = b.dia_fechamento ?? 1
  const ciclo = cicloAtual(diaFechamento, hoje)
  const mes = ciclo.mesRef
  const ano = ciclo.anoRef
  const modoMeta: ModoMeta = b.modo_meta ?? 'comissao'
  const base = valorBase(b.modo_meta, b.base_meta)
  const mostrarFaturamentoGeral = b.mostrar_faturamento_geral ?? true

  const [{ data: metaRaw }, excecoes] = await Promise.all([
    db.from('metas')
      .select('id, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, faturamento_acumulado, numero_atendimentos')
      .eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    lerExcecoesCalendario(db, b.id),
  ])
  const meta = metaRaw as { id: string; meta_coletiva: number; meta_coletiva_bronze: number; meta_coletiva_prata: number; faturamento_acumulado: number; numero_atendimentos: number } | null

  const { data: metasIndRaw } = meta
    ? await db.from('metas_individuais').select('*').eq('meta_id', meta.id)
    : { data: [] }
  const metasIndividuais = (metasIndRaw ?? []) as MetaIndividual[]

  const { barbeiros, lancamentos, ranking } = await carregarBaseDoCiclo(db, b.id, mes, ano, metasIndividuais)
  const idsTodos = ranking.map((r) => r.id)

  const [gam, fotos, historicoPorBarbeiro, historicoCasa] = await Promise.all([
    carregarGamificacao(db, {
      barbeariaId: b.id, mes, ano, ciclo, ehPeriodoAtual: true, hoje, barbeiros, ranking,
      garantirCampanha: false,
    }),
    lerFotos(db, b.id, idsTodos, ciclo),
    buscarHistoricoMesesPorBarbeiros(db, idsTodos, mes, ano, 4, diaFechamento),
    buscarHistoricoBarbearia(db, b.id, mes, ano, 2, diaFechamento),
  ])

  // Mesma precedência do painel 1.0: o faturamento da casa lançado, senão a
  // soma dos acumulados dos barbeiros.
  const somaBase = lancamentos.reduce((s: number, l: Lancamento) => s + (Number(l.comissao_acumulada) || 0), 0)
  const valorCasa = (Number(meta?.faturamento_acumulado) || 0) > 0 ? Number(meta!.faturamento_acumulado) : somaBase

  const hojeIso = isoDe(hoje)
  const lancouHoje = Array.from(fotos.values()).some((m) => m.has(hojeIso))
  const calendario = montarCalendario(ciclo, hoje, { diasTrabalhados: b.dias_trabalhados ?? null, ...excecoes }, lancouHoje)
  const diasIso = calendario.dias.map((d) => d.iso)
  const ate = calendario.indiceHoje >= 0 ? calendario.indiceHoje : diasIso.length - 1

  const [projecao, comparativo] = await Promise.all([
    carregarProjecao(db, {
      barbeariaId: b.id, ciclo, diaFechamento, hoje, ehPeriodoAtual: true,
      barbeiros: ranking.map((r) => ({ id: r.id, comissao: r.comissao, dias_trabalho_mes: r.dias_trabalho_mes })),
      diasTrabalhoPadrao: b.dias_trabalho_padrao ?? null,
      operacao: { diasTrabalhados: b.dias_trabalhados ?? null, ...excecoes },
      baseEhComissao: base === 'comissao',
    }),
    montarComparativoPeriodo(db, {
      barbeariaId: b.id, ciclo, diaFechamento, hoje, ehPeriodoAtual: true,
      barbeiroIds: idsTodos,
      totalAtual: valorCasa,
      totalAnteriorCheio: historicoCasa[historicoCasa.length - 2]?.comissao ?? 0,
      atualPorBarbeiro: Object.fromEntries(ranking.map((r) => [r.id, r.comissao])),
      anteriorCheioPorBarbeiro: Object.fromEntries(idsTodos.map((id) => {
        const h = historicoPorBarbeiro[id] ?? []
        return [id, h[h.length - 2]?.comissao ?? 0]
      })),
    }),
  ])

  const lancPor = new Map<string, Lancamento & { valor_faturamento?: number | null; valor_comissao?: number | null; numero_atendimentos?: number | null; updated_at?: string }>()
  for (const l of lancamentos) lancPor.set(l.barbeiro_id, l)

  const equipe: BarbeiroPainel[] = ranking
    .filter((r) => r.tipo !== 'recepcionista')
    .map((r) => {
      const l = lancPor.get(r.id)
      const fotosDele = fotos.get(r.id) ?? new Map<string, number>()
      const curva = curvaAcumulada(fotosDele, diasIso, ate)
      const marcas = diasIso.slice(0, ate + 1).map((iso) => fotosDele.has(iso))
      const situacao = situacaoFaixa(r.comissao, r.metaInd ? { bronze: r.metaInd.bronze_comm, prata: r.metaInd.prata_comm, ouro: r.metaInd.ouro_comm } : null)
      const trabalho = diasDoBarbeiro(calendario.trabalho, r.dias_trabalho_mes)
      const alvoReta = situacao.proxima?.alvo ?? situacao.topo?.alvo ?? 0
      const reta = retaDaMeta(alvoReta, calendario.dias)
      const primeira = situacao.lista[0]?.alvo ?? 0
      const ganhoHoje = lancouHoje && calendario.indiceHoje >= 0 && fotosDele.has(hojeIso)
        ? Math.max(0, (curva[calendario.indiceHoje] ?? 0) - (curva[calendario.indiceHoje - 1] ?? 0))
        : 0
      return {
        id: r.id,
        nome: r.nome,
        foto: r.foto_url ?? null,
        codigo: r.link_codigo,
        valor: r.comissao,
        faturamento: l?.valor_faturamento != null ? Number(l.valor_faturamento) : null,
        comissao: l?.valor_comissao != null ? Number(l.valor_comissao) : null,
        atendimentos: r.atendimentosMes,
        situacao,
        trabalho,
        porDia: porDia(situacao.falta, trabalho.restantes),
        ritmo: ritmoAteHoje(r.comissao, primeira, trabalho.feitos, trabalho.total),
        projecao: resumoProjecao(projecao?.porBarbeiro[r.id]),
        anterior: comparativo.porBarbeiro[r.id]?.anterior ?? 0,
        hoje: ganhoHoje,
        curva,
        fotos: marcas,
        reta,
        sequencia: alvoReta > 0 ? sequenciaNoRitmo(curva, reta, marcas) : 0,
        pontos: gam.pontosMap[r.id] ?? 0,
        historico: historicoPorBarbeiro[r.id] ?? [],
      }
    })

  // ── A casa ──
  const situacaoCasa = situacaoFaixa(valorCasa, meta ? { bronze: meta.meta_coletiva_bronze, prata: meta.meta_coletiva_prata, ouro: meta.meta_coletiva } : null)
  const curvaBase = somarCurvas(idsTodos.map((id) => curvaAcumulada(fotos.get(id) ?? new Map(), diasIso, ate)))
  const { serie: curvaCasa, medida } = escalarCurva(curvaBase, valorCasa)
  const alvoCasa = situacaoCasa.proxima ?? situacaoCasa.topo
  const retaCasa = alvoCasa ? retaDaMeta(alvoCasa.alvo, calendario.dias) : []
  const hojeCasa = lancouHoje && calendario.indiceHoje >= 0
    ? Math.max(0, (curvaCasa[calendario.indiceHoje] ?? 0) - (curvaCasa[calendario.indiceHoje - 1] ?? 0))
    : 0
  const atendCasa = (Number(meta?.numero_atendimentos) || 0) > 0
    ? Number(meta!.numero_atendimentos)
    : ranking.reduce((s, r) => s + (r.atendimentosMes || 0), 0)
  const ultimoLancamento = lancamentos
    .map((l) => (l as Lancamento & { updated_at?: string }).updated_at ?? null)
    .filter((x): x is string => !!x)
    .sort()
    .pop() ?? null

  const nomePor = new Map(barbeiros.map((x) => [x.id, x.nome]))
  const campanha = gam.modoAtual !== 'metas' && gam.campanha && gam.campanha.ativo !== false
    ? {
        ativa: true,
        quemLanca: gam.campanha.quem_lanca ?? null,
        minPontos: Number(gam.campanha.min_pontos) || 0,
        ranking: gam.rankingPontosBarb.map((x) => ({ id: x.id, nome: nomePor.get(x.id) ?? '', pontos: x.pts })),
      }
    : null

  return {
    barbearia: { id: b.id, nome: b.nome, logoUrl: b.logo_url },
    ciclo: { label: ciclo.label, mes, ano, inicioIso: ciclo.inicioIso, fimIso: ciclo.fimIso },
    calendario,
    modo: {
      modoMeta,
      base,
      rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão',
      mostrarFaturamentoGeral,
      mostrarTicket: b.mostrar_ticket_medio ?? false,
    },
    casa: {
      valor: valorCasa,
      fonte: (Number(meta?.faturamento_acumulado) || 0) > 0 ? 'faturamento' : 'equipe',
      situacao: situacaoCasa,
      porDia: porDia(situacaoCasa.falta, calendario.trabalho.restantes),
      projecao: projecao ? (() => {
        const r = resumoProjecao(projecao.casa)
        return r ? { ...r, totalAnterior: projecao.casa.totalCicloAnterior } : null
      })() : null,
      anterior: comparativo.coletivo.anterior,
      labelAnterior: comparativo.labelAnterior,
      curva: curvaCasa,
      curvaMedida: medida,
      reta: retaCasa,
      alvoReta: alvoCasa ? { nome: alvoCasa.nome, alvo: alvoCasa.alvo } : null,
      hoje: hojeCasa,
      atendimentos: atendCasa,
      ultimoLancamento,
    },
    equipe,
    campanha,
    premiacao: gam.premiacao?.temPremiacao ? { jaGarantido: gam.premiacao.totalJaGarantido } : null,
  }
}
