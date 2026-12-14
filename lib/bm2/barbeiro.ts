/**
 * BARBERMETA 2.0 · os números da tela do barbeiro (/b2/[codigo]).
 *
 * O link é o segredo do barbeiro (como o /b de sempre). A leitura é com o
 * cliente de serviço, então TODA regra de privacidade do 1.0 é aplicada aqui,
 * no servidor, antes de qualquer número sair para o navegador:
 *   - visibilidade_ranking 'proprio'  → nada sobre os colegas;
 *   - visibilidade_ranking 'posicoes' → nome e posição, sem R$ de ninguém;
 *   - mostrar_faturamento_geral false → o R$ da casa não sai (só o %).
 * Nada aqui escreve no banco.
 */
import { cicloAtual, hojeBrasil } from '@/lib/ciclo'
import { turboLigado } from './ferramentas'
import { carregarBaseDoCiclo, carregarGamificacao } from '@/lib/premios/servidor'
import { carregarProjecao } from '@/lib/projecao/servidor'
import { montarComparativoPeriodo } from '@/lib/comparativoPeriodo'
import { buscarHistoricoMeses, type HistoricoMes } from '@/lib/historicoMeses'
import { lerExcecoesCalendario } from '@/lib/operacao/excecoes'
import { valorBase } from '@/lib/modoMeta'
import type { MetaIndividual } from '@/types/database'
import { barbeariaTemBm2 } from './acesso'
import { carregarMesesPassados, nivelEMissoes, type ResumoNivel, type Missao, type Medalha } from './conquistas'
import { montarCalendario, lerFotos, type Calendario, type ProjecaoResumo } from './dono'
import {
  situacaoFaixa, porDia, curvaAcumulada, retaDaMeta, sequenciaNoRitmo, ritmoAteHoje,
  diasDoBarbeiro, posicaoNoRanking, type SituacaoFaixa,
} from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface TelaBarbeiro {
  barbeiro: { id: string; nome: string; foto: string | null; codigo: string; recepcao: boolean }
  barbearia: { id: string; nome: string; logoUrl: string | null }
  ciclo: { label: string; mes: number; ano: number }
  rotuloBase: 'comissão' | 'faturamento'
  calendario: Calendario
  valor: number
  atendimentos: number
  situacao: SituacaoFaixa
  trabalho: { total: number; feitos: number; restantes: number }
  porDia: number
  ritmo: { esperado: number; razao: number }
  projecao: ProjecaoResumo | null
  anterior: number
  labelAnterior: string
  hoje: number
  curva: number[]
  reta: number[]
  sequencia: number
  historico: HistoricoMes[]
  /** null = o dono não deixa ver os colegas. */
  rival: {
    posicao: number
    total: number
    acima: { nome: string; diferenca: number | null } | null
    abaixo: { nome: string; diferenca: number | null } | null
  } | null
  casa: {
    /** null quando o dono escondeu o faturamento geral. */
    valor: number | null
    situacao: { temMeta: boolean; atingida: string | null; proxima: string | null; pctTopo: number; pctProxima: number }
  }
  pontos: { meus: number; posicao: number; total: number; minimo: number; podeLancar: boolean } | null
  premio: { jaGarantido: number; proximo: { faixa: string; valor: number; falta: number } | null } | null
  nivel: ResumoNivel
  missoes: Missao[]
  medalhas: Medalha[]
  /**
   * A comissão do mês dividida (Turbo ligado e relatório salvo): produtos =
   * as vendas de produto conferidas com o relatório; serviços = o resto.
   */
  divisao: { servicos: number; produtos: number; vendasProdutos: number; conferidoEm: string } | null
}

export type ResultadoTelaBarbeiro =
  | { tipo: 'ok'; tela: TelaBarbeiro }
  | { tipo: 'nao_existe' }
  | { tipo: 'sem_bm2'; codigo: string }

export async function carregarTelaBarbeiro(db: Db, codigo: string): Promise<ResultadoTelaBarbeiro> {
  const { data: eu } = await db
    .from('barbeiros')
    .select('id, nome, foto_url, link_codigo, tipo, barbearia_id, dias_trabalho_mes')
    .eq('link_codigo', codigo)
    .eq('ativo', true)
    .maybeSingle()
  if (!eu) return { tipo: 'nao_existe' }
  if (!(await barbeariaTemBm2(db, eu.barbearia_id))) return { tipo: 'sem_bm2', codigo }

  const { data: b } = await db
    .from('barbearias')
    .select('id, nome, logo_url, dia_fechamento, visibilidade_ranking, mostrar_faturamento_geral, modalidade, dias_trabalho_padrao, dias_trabalhados, modo_meta, base_meta')
    .eq('id', eu.barbearia_id)
    .maybeSingle()
  if (!b) return { tipo: 'nao_existe' }

  const hoje = hojeBrasil()
  const diaFechamento = b.dia_fechamento ?? 1
  const ciclo = cicloAtual(diaFechamento, hoje)
  const mes = ciclo.mesRef
  const ano = ciclo.anoRef
  const base = valorBase(b.modo_meta, b.base_meta)
  const visibilidade: 'completo' | 'posicoes' | 'proprio' = b.visibilidade_ranking ?? 'completo'
  const mostrarCasa = b.mostrar_faturamento_geral ?? true
  const ehRecepcao = eu.tipo === 'recepcionista'
  const mesmoGrupo = (tipo: string | null) => (ehRecepcao ? tipo === 'recepcionista' : tipo !== 'recepcionista')

  const [{ data: metaRaw }, excecoes] = await Promise.all([
    db.from('metas')
      .select('id, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, faturamento_acumulado')
      .eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    lerExcecoesCalendario(db, b.id),
  ])
  const meta = metaRaw as { id: string; meta_coletiva: number; meta_coletiva_bronze: number; meta_coletiva_prata: number; faturamento_acumulado: number } | null
  const { data: miRaw } = meta ? await db.from('metas_individuais').select('*').eq('meta_id', meta.id) : { data: [] }
  const metasIndividuais = (miRaw ?? []) as MetaIndividual[]

  const { barbeiros, lancamentos, ranking } = await carregarBaseDoCiclo(db, b.id, mes, ano, metasIndividuais)
  const meuItem = ranking.find((r) => r.id === eu.id)
  const valor = meuItem?.comissao ?? 0

  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`
  const [gam, fotos, { data: fotoHoje }, historico, passadosPor, turbo] = await Promise.all([
    carregarGamificacao(db, { barbeariaId: b.id, mes, ano, ciclo, ehPeriodoAtual: true, hoje, barbeiros, ranking, garantirCampanha: false }),
    lerFotos(db, b.id, [eu.id], ciclo),
    db.from('lancamentos_diarios').select('id').eq('barbearia_id', b.id).eq('data', hojeIso).limit(1),
    buscarHistoricoMeses(db, eu.id, mes, ano, 4, diaFechamento),
    carregarMesesPassados(db, b.id, mes, ano, 6, eu.id),
    turboLigado(db, b.id).catch(() => false),
  ])

  const lancouHoje = ((fotoHoje ?? []) as unknown[]).length > 0
  const calendario = montarCalendario(ciclo, hoje, { diasTrabalhados: b.dias_trabalhados ?? null, ...excecoes }, lancouHoje)
  const diasIso = calendario.dias.map((d) => d.iso)
  const ate = calendario.indiceHoje >= 0 ? calendario.indiceHoje : diasIso.length - 1
  const minhasFotos = fotos.get(eu.id) ?? new Map<string, number>()
  const curva = curvaAcumulada(minhasFotos, diasIso, ate)
  const marcas = diasIso.slice(0, ate + 1).map((iso) => minhasFotos.has(iso))

  const mi = meuItem?.metaInd ?? null
  const situacao = situacaoFaixa(valor, mi ? { bronze: mi.bronze_comm, prata: mi.prata_comm, ouro: mi.ouro_comm } : null)
  const trabalho = diasDoBarbeiro(calendario.trabalho, eu.dias_trabalho_mes)
  const alvoReta = situacao.proxima?.alvo ?? situacao.topo?.alvo ?? 0
  const reta = retaDaMeta(alvoReta, calendario.dias)
  const ganhoHoje = lancouHoje && calendario.indiceHoje >= 0 && minhasFotos.has(hojeIso)
    ? Math.max(0, (curva[calendario.indiceHoje] ?? 0) - (curva[calendario.indiceHoje - 1] ?? 0))
    : 0

  const [projecao, comparativo] = await Promise.all([
    carregarProjecao(db, {
      barbeariaId: b.id, ciclo, diaFechamento, hoje, ehPeriodoAtual: true,
      barbeiros: [{ id: eu.id, comissao: valor, dias_trabalho_mes: eu.dias_trabalho_mes }],
      diasTrabalhoPadrao: b.dias_trabalho_padrao ?? null,
      operacao: { diasTrabalhados: b.dias_trabalhados ?? null, ...excecoes },
      baseEhComissao: base === 'comissao',
    }),
    montarComparativoPeriodo(db, {
      barbeariaId: b.id, ciclo, diaFechamento, hoje, ehPeriodoAtual: true,
      barbeiroIds: [eu.id],
      totalAtual: valor,
      totalAnteriorCheio: historico[historico.length - 2]?.comissao ?? 0,
      atualPorBarbeiro: { [eu.id]: valor },
      anteriorCheioPorBarbeiro: { [eu.id]: historico[historico.length - 2]?.comissao ?? 0 },
    }),
  ])
  const p = projecao?.porBarbeiro[eu.id]

  // ── Colegas (respeitando o que o dono deixa ver) ──
  const autonomo = b.modalidade === 'sozinho'
  let rival: TelaBarbeiro['rival'] = null
  if (visibilidade !== 'proprio' && !autonomo) {
    const grupo = ranking.filter((r) => mesmoGrupo(r.tipo)).map((r) => ({ id: r.id, nome: r.nome, valor: r.comissao }))
    const pos = posicaoNoRanking(grupo, eu.id)
    if (pos && pos.total > 1) {
      const comValor = visibilidade === 'completo'
      rival = {
        posicao: pos.posicao,
        total: pos.total,
        acima: pos.acima ? { nome: pos.acima.item.nome, diferenca: comValor ? pos.acima.diferenca : null } : null,
        abaixo: pos.abaixo ? { nome: pos.abaixo.item.nome, diferenca: comValor ? pos.abaixo.diferenca : null } : null,
      }
    }
  }

  // ── A casa ──
  const somaBase = lancamentos.reduce((s: number, l: { comissao_acumulada: number | null }) => s + (Number(l.comissao_acumulada) || 0), 0)
  const valorCasa = (Number(meta?.faturamento_acumulado) || 0) > 0 ? Number(meta!.faturamento_acumulado) : somaBase
  const sitCasa = situacaoFaixa(valorCasa, meta ? { bronze: meta.meta_coletiva_bronze, prata: meta.meta_coletiva_prata, ouro: meta.meta_coletiva } : null)

  // ── Pontos e prêmios ──
  const campanhaOn = gam.modoAtual !== 'metas' && gam.campanha && gam.campanha.ativo !== false
  let pontos: TelaBarbeiro['pontos'] = null
  if (campanhaOn) {
    const lista = ehRecepcao ? gam.rankingPontosRecep : gam.rankingPontosBarb
    const i = lista.findIndex((x) => x.id === eu.id)
    pontos = {
      meus: gam.pontosMap[eu.id] ?? 0,
      posicao: i >= 0 ? i + 1 : 0,
      total: lista.length,
      minimo: Number(ehRecepcao ? gam.campanha?.min_pontos_recep : gam.campanha?.min_pontos) || 0,
      podeLancar: gam.campanha?.quem_lanca !== 'dono' && !(turbo && !ehRecepcao),
    }
  }
  const pb = gam.premiacao?.temPremiacao ? gam.premiacao.barbeiros.find((x) => x.barbeiroId === eu.id) : null
  const premio: TelaBarbeiro['premio'] = pb
    ? {
        jaGarantido: pb.jaGarantido,
        proximo: pb.proxMetaTierLabel && pb.proxMetaPremio > 0 ? { faixa: pb.proxMetaTierLabel, valor: pb.proxMetaPremio, falta: pb.proxMetaFalta } : null,
      }
    : null

  const nomesFaixa: Record<string, string> = { bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro' }
  const anterior = comparativo.porBarbeiro[eu.id]?.anterior ?? 0
  const sequencia = alvoReta > 0 ? sequenciaNoRitmo(curva, reta, marcas) : 0
  const atendimentos = meuItem?.atendimentosMes ?? 0
  const { nivel, missoes, medalhas } = nivelEMissoes({
    passados: passadosPor.get(eu.id) ?? [],
    valor,
    situacao,
    anterior,
    atendimentos,
    atendimentosMesPassado: historico.length >= 2 ? historico[historico.length - 2].atendimentos : null,
    sequencia,
    rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão',
  })

  // ── Comissão dividida em serviços e produtos (Turbo + relatório do sistema) ──
  let divisao: TelaBarbeiro['divisao'] = null
  if (base !== 'faturamento' && !ehRecepcao && valor > 0 && diasIso.length) {
    try {
      const { data: lanc } = await db.from('lancamentos').select('updated_at').eq('barbeiro_id', eu.id).eq('mes', mes).eq('ano', ano).maybeSingle()
      const conferidoEm = (lanc as { updated_at?: string } | null)?.updated_at
      if (conferidoEm) {
        const { produtosConferidos } = await import('./vendasBarbeiro')
        const p = await produtosConferidos(b.id, eu.id, diasIso[0], diasIso[diasIso.length - 1], conferidoEm)
        if (p && p.vendas > 0 && p.comissao <= valor) {
          divisao = { servicos: Math.round((valor - p.comissao) * 100) / 100, produtos: p.comissao, vendasProdutos: p.vendas, conferidoEm }
        }
      }
    } catch (e) {
      console.error('[b2] divisão da comissão:', e)
    }
  }

  return {
    tipo: 'ok',
    tela: {
      barbeiro: { id: eu.id, nome: eu.nome, foto: eu.foto_url ?? null, codigo: eu.link_codigo, recepcao: ehRecepcao },
      barbearia: { id: b.id, nome: b.nome, logoUrl: b.logo_url ?? null },
      ciclo: { label: ciclo.label, mes, ano },
      rotuloBase: base === 'faturamento' ? 'faturamento' : 'comissão',
      calendario,
      valor,
      atendimentos,
      situacao,
      trabalho,
      porDia: porDia(situacao.falta, trabalho.restantes),
      ritmo: ritmoAteHoje(valor, situacao.lista[0]?.alvo ?? 0, trabalho.feitos, trabalho.total),
      projecao: p && p.temProjecao
        ? { esperado: p.esperado, conservador: p.faixa?.conservador ?? null, otimista: p.faixa?.otimista ?? null, confianca: p.confianca, cicloFechado: p.cicloFechado }
        : null,
      anterior,
      labelAnterior: comparativo.labelAnterior,
      hoje: ganhoHoje,
      curva,
      reta,
      sequencia,
      historico,
      rival,
      casa: autonomo
        ? { valor: null, situacao: { temMeta: false, atingida: null, proxima: null, pctTopo: 0, pctProxima: 0 } }
        : {
            valor: mostrarCasa ? valorCasa : null,
            situacao: {
              temMeta: sitCasa.temMeta,
              atingida: sitCasa.atingida ? nomesFaixa[sitCasa.atingida] : null,
              proxima: sitCasa.proxima ? nomesFaixa[sitCasa.proxima.nome] : null,
              pctTopo: sitCasa.pctTopo,
              pctProxima: sitCasa.pctProxima,
            },
          },
      pontos,
      premio,
      nivel,
      missoes,
      medalhas,
      divisao,
    },
  }
}
