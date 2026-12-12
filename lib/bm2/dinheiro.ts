/**
 * BARBERMETA 2.0 · gerente, parte do dinheiro (regra pura, sem banco).
 *
 *   - Dinheiro na mesa: no começo do ciclo, quanto o mês passado deixou de
 *     faturar com ticket abaixo da equipe e quanto faltou para o Bronze.
 *   - Dia do lucro: o dia em que o faturamento do mês passou as contas do
 *     Financeiro + as comissões que o dono LANÇOU (nada é calculado aqui).
 *   - Previsão de queda: perto do fim do ciclo, se o mesmo par de meses do ano
 *     passado caiu, avisa quanto e manda o plano para segurar.
 *   - Meta de trás pra frente: do lucro que o dono quer até o faturamento,
 *     os atendimentos e a parte de cada barbeiro.
 */
import type { MensagemGerente, Bloco } from './gerente'
import { reais, pct, primeiroNome } from './formato'

// ═══════════════════════════════════════════════════════════════════════════
// DINHEIRO NA MESA
// ═══════════════════════════════════════════════════════════════════════════

export interface BarbeiroMesa {
  id: string
  nome: string
  /** Valor-base do mês (o da meta). */
  valor: number
  faturamento: number
  atendimentos: number
  /** Bronze do barbeiro no mês (0 = sem meta). */
  bronze: number
}

export interface EntradaMesa {
  mes: number
  ano: number
  mesNome: string
  rotuloBase: 'comissão' | 'faturamento'
  equipe: BarbeiroMesa[]
}

export function ticketDaEquipe(eq: BarbeiroMesa[]): number | null {
  const fat = eq.reduce((s, b) => s + (b.faturamento > 0 && b.atendimentos > 0 ? b.faturamento : 0), 0)
  const at = eq.reduce((s, b) => s + (b.faturamento > 0 && b.atendimentos > 0 ? b.atendimentos : 0), 0)
  return at >= 20 ? fat / at : null
}

export function dinheiroNaMesa(e: EntradaMesa): MensagemGerente | null {
  const tEq = ticketDaEquipe(e.equipe)
  const porTicket = tEq
    ? e.equipe
      .filter((b) => b.faturamento > 0 && b.atendimentos >= 10)
      .map((b) => {
        const t = b.faturamento / b.atendimentos
        return { b, t, perda: t < tEq ? Math.round((tEq - t) * b.atendimentos) : 0 }
      })
      .filter((x) => x.perda >= 50)
      .sort((a, z) => z.perda - a.perda)
    : []
  const totalTicket = porTicket.reduce((s, x) => s + x.perda, 0)
  const faltaBronze = e.equipe.filter((b) => b.bronze > 0 && b.valor < b.bronze)
  const totalBronze = faltaBronze.reduce((s, b) => s + (b.bronze - b.valor), 0)
  if (totalTicket < 100 && totalBronze < 100) return null

  const blocos: Bloco[] = []
  const numeros: { rotulo: string; valor: string; tom?: 'bom' | 'ruim' }[] = []
  if (totalTicket >= 100) numeros.push({ rotulo: 'Ticket abaixo da equipe', valor: reais(totalTicket), tom: 'ruim' })
  if (totalBronze >= 100) numeros.push({ rotulo: `Faltou para o Bronze (${e.rotuloBase})`, valor: reais(totalBronze), tom: 'ruim' })
  if (tEq) numeros.push({ rotulo: 'Ticket da equipe', valor: reais(tEq) })
  blocos.push({ t: 'numeros', itens: numeros })
  if (porTicket.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Onde ficou o ticket',
      itens: porTicket.slice(0, 4).map((x) => `${primeiroNome(x.b.nome)}: ticket ${reais(x.t)} em ${x.b.atendimentos} atendimentos = ${reais(x.perda)} a menos`),
    })
  }
  if (faltaBronze.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Quem ficou perto do Bronze',
      itens: faltaBronze.sort((a, z) => (a.bronze - a.valor) - (z.bronze - z.valor)).slice(0, 4)
        .map((b) => `${primeiroNome(b.nome)}: faltaram ${reais(b.bronze - b.valor)} (${pct((b.valor / b.bronze) * 100)} do Bronze)`),
    })
  }
  blocos.push({
    t: 'texto',
    v: porTicket.length
      ? `💡 Para buscar este mês: cada corte termina com uma oferta (barba, sobrancelha ou um produto). Comece por ${primeiroNome(porTicket[0].b.nome)}, que tem a maior diferença.`
      : '💡 Para buscar este mês: combine o ritmo por dia com quem ficou perto e acompanhe no dia 10.',
  })
  const total = totalTicket + (totalTicket >= 100 ? 0 : totalBronze)
  return {
    para: 'dono',
    tipo: 'mesa-dono',
    marco: `mesa:${e.ano}-${e.mes}`,
    titulo: `Dinheiro na mesa em ${e.mesNome}: ${reais(total)}`,
    corpo: totalTicket >= 100
      ? `Com o ticket da equipe em todos, ${e.mesNome} teria ${reais(totalTicket)} a mais.`
      : `Faltaram ${reais(totalBronze)} para todos baterem o Bronze em ${e.mesNome}.`,
    blocos,
    acoes: [{ rotulo: 'Ver o ticket da equipe', href: '/v2/equipe?aba=ticket', principal: true }],
    dados: { totalTicket, totalBronze },
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// DIA DO LUCRO
// ═══════════════════════════════════════════════════════════════════════════

export interface ContasDoMes {
  /** Contas da empresa no Financeiro (a pagar do mês) + salários fixos. */
  contas: number
  /** Comissões que o dono lançou no mês (nunca calculadas). */
  comissoes: number
}

export function faltaParaLucro(faturamento: number, c: ContasDoMes): number {
  return Math.max(0, c.contas + c.comissoes - faturamento)
}

export function blocoContas(faturamento: number, c: ContasDoMes): Bloco {
  const total = c.contas + c.comissoes
  const falta = faltaParaLucro(faturamento, c)
  return {
    t: 'barra',
    rotulo: 'Contas do mês pagas',
    pct: total > 0 ? Math.min(100, (faturamento / total) * 100) : 100,
    detalhe: falta > 0 ? `faltam ${reais(falta)}` : 'tudo pago, agora é lucro',
  }
}

export function diaDoLucro(e: { mes: number; ano: number; mesNome: string; faturamento: number; contas: ContasDoMes; diaDoCiclo: number }): MensagemGerente | null {
  const total = e.contas.contas + e.contas.comissoes
  if (total <= 0 || e.faturamento < total) return null
  return {
    para: 'dono',
    tipo: 'lucro-dono',
    marco: `lucro:${e.ano}-${e.mes}`,
    titulo: `🎉 As contas de ${e.mesNome} estão pagas`,
    corpo: `O faturamento passou ${reais(total)} no ${e.diaDoCiclo}º dia. Daqui até o fim do mês, o que entrar é lucro.`,
    blocos: [
      {
        t: 'numeros',
        itens: [
          { rotulo: 'Faturamento', valor: reais(e.faturamento), tom: 'bom' },
          { rotulo: 'Contas do mês', valor: reais(e.contas.contas) },
          ...(e.contas.comissoes > 0 ? [{ rotulo: 'Comissões lançadas', valor: reais(e.contas.comissoes) }] : []),
        ],
      },
      { t: 'texto', v: 'Conta feita com o que está no Financeiro e com as comissões que você lançou. Conta nova no Financeiro muda este número.' },
      { t: 'texto', v: '💡 Bom dia para contar à equipe: a partir daqui cada atendimento a mais é crescimento da casa.' },
    ],
    acoes: [{ rotulo: 'Abrir o Financeiro', href: '/v2/financeiro', principal: true }],
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// PREVISÃO DE QUEDA
// ═══════════════════════════════════════════════════════════════════════════

export function previsaoDeQueda(e: {
  alvo: { mes: number; ano: number }
  atualNome: string
  alvoNome: string
  /** O mesmo par de meses no ano passado. */
  anoPassadoAtual: number
  anoPassadoAlvo: number
  /** Previsão (ou valor) do mês atual. */
  atual: number
}): MensagemGerente | null {
  if (e.anoPassadoAtual <= 0 || e.anoPassadoAlvo <= 0) return null
  const queda = 1 - e.anoPassadoAlvo / e.anoPassadoAtual
  if (queda < 0.08) return null
  const esperado = e.atual > 0 ? Math.round(e.atual * (1 - queda)) : null
  return {
    para: 'dono',
    tipo: 'queda-dono',
    marco: `queda:${e.alvo.ano}-${e.alvo.mes}`,
    titulo: `${e.alvoNome[0].toUpperCase()}${e.alvoNome.slice(1)} costuma cair ${pct(queda * 100)}`,
    corpo: `Ano passado, ${e.alvoNome} fechou ${pct(queda * 100)} abaixo de ${e.atualNome}. Dá para segurar com 3 ações.`,
    blocos: [
      {
        t: 'numeros',
        itens: [
          { rotulo: `${e.atualNome} (ano passado)`, valor: reais(e.anoPassadoAtual) },
          { rotulo: `${e.alvoNome} (ano passado)`, valor: reais(e.anoPassadoAlvo), tom: 'ruim' },
          ...(esperado ? [{ rotulo: `Se repetir, ${e.alvoNome}`, valor: reais(esperado), tom: 'ruim' as const }] : []),
        ],
      },
      {
        t: 'lista',
        titulo: 'Plano para segurar',
        itens: [
          `Agende já o retorno dos clientes de ${e.atualNome}: cada barbeiro manda mensagem para quem cortou com ele.`,
          'Pontos em dobro nos dias mais fracos da semana durante a primeira quinzena.',
          `Meta de produto e assinatura em ${e.alvoNome}: é o que compensa quando entra menos cliente.`,
        ],
      },
    ],
    acoes: [{ rotulo: 'Ver as metas', href: '/v2/metas', principal: true }],
  }
}

/** Nos últimos 7 dias do ciclo. */
export function janelaDaQueda(totalDias: number, indiceHoje: number): boolean {
  return indiceHoje >= 0 && totalDias - 1 - indiceHoje <= 6
}

// ═══════════════════════════════════════════════════════════════════════════
// META DE TRÁS PRA FRENTE
// ═══════════════════════════════════════════════════════════════════════════

export interface EntradaTras {
  /** Quanto o dono quer tirar por mês. */
  lucro: number
  /** De cada R$ 100 que entram, quanto sobra (0–100). */
  margem: number
  ticket: number | null
  diasTrabalho: number
  /** Parte de cada barbeiro no faturamento (soma ~1). */
  participacao: { id: string; nome: string; parte: number }[]
  /** Média de faturamento dos últimos meses (para comparar). */
  media: number | null
}

export interface ResultadoTras {
  faturamento: number
  porDia: number
  atendimentos: number | null
  atendimentosPorDia: number | null
  crescimento: number | null
  barbeiros: { id: string; nome: string; faturamento: number }[]
}

export function metaDeTrasPraFrente(e: EntradaTras): ResultadoTras | null {
  if (!(e.lucro > 0) || !(e.margem > 0) || e.margem >= 100) return null
  const faturamento = Math.round(e.lucro / (e.margem / 100) / 100) * 100
  const dias = Math.max(1, e.diasTrabalho)
  const atend = e.ticket && e.ticket > 0 ? Math.ceil(faturamento / e.ticket) : null
  const somaPartes = e.participacao.reduce((s, x) => s + x.parte, 0)
  return {
    faturamento,
    porDia: Math.round(faturamento / dias),
    atendimentos: atend,
    atendimentosPorDia: atend ? Math.ceil(atend / dias) : null,
    crescimento: e.media && e.media > 0 ? faturamento / e.media - 1 : null,
    barbeiros: e.participacao.map((x) => ({
      id: x.id,
      nome: x.nome,
      faturamento: Math.round((faturamento * (somaPartes > 0 ? x.parte / somaPartes : 1 / e.participacao.length)) / 50) * 50,
    })),
  }
}
