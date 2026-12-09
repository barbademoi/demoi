/**
 * BarberMeta 2.0 · o pacote de números que o Pergunte manda para a IA.
 *
 * Puro: recebe o PainelDono (o mesmo do Hoje) e devolve um objeto pequeno,
 * com nomes de campo em português, só com o que a IA precisa. Nada de id,
 * código de link ou foto: a IA não precisa e não deve ver.
 *
 * O campo de comissão se chama "comissao_lancada" de propósito: é o número
 * que o dono digitou, não uma conta do BarberMeta.
 */
import type { PainelDono, BarbeiroPainel } from './dono'
import { NOMES_FAIXA } from './numeros'

const r = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v))

/** Quanto entrou nos últimos `n` dias da curva acumulada, e nos `n` antes. */
export function ganhoDaJanela(curva: number[], n = 7): { ultimos: number; anteriores: number | null } {
  const fim = curva.length - 1
  if (fim < 0) return { ultimos: 0, anteriores: null }
  const em = (i: number) => (i < 0 ? 0 : curva[i] ?? 0)
  const ultimos = Math.max(0, em(fim) - em(fim - n))
  const anteriores = fim - n >= 0 ? Math.max(0, em(fim - n) - em(fim - 2 * n)) : null
  return { ultimos, anteriores }
}

function faixa(s: BarbeiroPainel['situacao']) {
  return {
    bateu: s.atingida ? NOMES_FAIXA[s.atingida] : null,
    proxima: s.proxima ? { faixa: NOMES_FAIXA[s.proxima.nome], alvo: r(s.proxima.alvo), falta: r(s.falta) } : null,
    faixas: s.temMeta ? s.lista.map((f) => ({ faixa: NOMES_FAIXA[f.nome], alvo: r(f.alvo) })) : null,
  }
}

export function montarContextoIa(p: PainelDono, agora = new Date()) {
  const base = p.modo.rotuloBase
  const fatTotalEquipe = p.equipe.reduce((s, b) => s + (b.faturamento ?? 0), 0)
  const atendTotalEquipe = p.equipe.reduce((s, b) => s + b.atendimentos, 0)
  const ticketEquipe = atendTotalEquipe > 0 && fatTotalEquipe > 0 ? fatTotalEquipe / atendTotalEquipe : null

  const equipe = p.equipe.map((b) => {
    const sem = ganhoDaJanela(b.curva)
    const ticket = b.faturamento != null && b.atendimentos > 0 ? b.faturamento / b.atendimentos : null
    return {
      nome: b.nome,
      [`valor_da_meta (${base})`]: r(b.valor),
      faturamento: r(b.faturamento),
      comissao_lancada: r(b.comissao),
      atendimentos: b.atendimentos,
      ticket_medio: r(ticket),
      meta: faixa(b.situacao),
      precisa_por_dia_para_proxima_faixa: r(b.porDia),
      dias_de_trabalho_restantes: b.trabalho.restantes,
      ritmo: b.ritmo.esperado > 0 ? `${Math.round(b.ritmo.razao * 100)}% do esperado até hoje` : null,
      previsao_fechamento: b.projecao ? r(b.projecao.esperado) : null,
      mesmo_ponto_do_mes_passado: r(b.anterior),
      entrou_hoje: r(b.hoje),
      ultimos_7_dias: r(sem.ultimos),
      '7_dias_antes': r(sem.anteriores),
      dias_seguidos_no_ritmo: b.sequencia,
      historico: b.historico.slice(-4).map((h) => ({ mes: h.label, [base]: r(h.comissao), atendimentos: h.atendimentos })),
    }
  })

  const semCasa = ganhoDaJanela(p.casa.curva)
  return {
    agora: agora.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit' }),
    barbearia: p.barbearia.nome,
    periodo: p.ciclo.label,
    meta_medida_em: base,
    dias_de_trabalho: p.calendario.trabalho,
    casa: {
      valor: r(p.casa.valor),
      vem_de: p.casa.fonte === 'faturamento' ? 'faturamento da casa lançado' : 'soma da equipe',
      atendimentos: p.casa.atendimentos,
      ticket_medio: p.casa.atendimentos > 0 && p.casa.fonte === 'faturamento' ? r(p.casa.valor / p.casa.atendimentos) : null,
      meta: faixa(p.casa.situacao),
      precisa_por_dia: r(p.casa.porDia),
      previsao_fechamento: p.casa.projecao ? r(p.casa.projecao.esperado) : null,
      [`mesmo_ponto_${p.casa.labelAnterior || 'do mes passado'}`]: r(p.casa.anterior),
      entrou_hoje: r(p.casa.hoje),
      ultimo_lancamento: p.casa.ultimoLancamento,
    },
    semana: {
      casa_ultimos_7_dias: r(semCasa.ultimos),
      casa_7_dias_antes: r(semCasa.anteriores),
      quem_mais_subiu_na_semana: [...equipe].sort((a, z) => (z.ultimos_7_dias ?? 0) - (a.ultimos_7_dias ?? 0)).slice(0, 3).map((b) => ({ nome: b.nome, valor: b.ultimos_7_dias })),
    },
    ticket_medio_da_equipe: r(ticketEquipe),
    premio_ja_garantido: p.premiacao ? r(p.premiacao.jaGarantido) : null,
    campanha_de_pontos: p.campanha?.ativa ? p.campanha.ranking.slice(0, 5).map((x) => ({ nome: x.nome, pontos: x.pontos })) : null,
    equipe,
  }
}

export type ContextoIa = ReturnType<typeof montarContextoIa>
