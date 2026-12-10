/**
 * PROJEÇÃO DE FECHAMENTO — "se continuar no ritmo".
 *
 *     projeção = acumulado + média por dia de trabalho × dias que ainda faltam
 *
 * É só isso. Uma conta que o dono refaz de cabeça e confere na mão.
 *
 * ── POR QUE O MODELO ANTERIOR FOI REMOVIDO ──────────────────────────────────
 * Havia três estimadores combinados — ritmo com peso por dia da semana, fração
 * típica dos ciclos anteriores, e tendência de crescimento. Em 10/12 ele
 * mostrou, na comunidade, projeção de R$ 19.531 para um barbeiro com R$ 3.581
 * acumulados e meta Ouro de R$ 8.000. O dono respondeu "acho que está bugado o
 * app", e estava certo.
 *
 * A causa: os pesos por dia da semana eram APRENDIDOS das fotos diárias e
 * depois usados como DIVISOR. Esse barbeiro só tinha fotos densas em um mês,
 * começando no dia 9 — então quarta e quinta apareciam como dias que "não
 * renderam nada", e os pesos saíam 0,02 e 0,00. Dividir o rendimento de um dia
 * normal por 0,02 dava R$ 25.857 de "rendimento diário". A média aparada
 * remove só o maior e o menor; com dois valores estourados, um sobrevivia e
 * levava o ritmo para R$ 3.177/dia em vez de R$ 450.
 *
 * O problema não era o ajuste de um coeficiente. Era o modelo inteiro apoiado
 * num dado que quase ninguém tem: fotos diárias densas, em vários ciclos. Esse
 * barbeiro tinha 4 de 6 meses com ZERO lançamento diário. Cada estimador
 * construído sobre isso é mais uma forma de errar feio em público — e errar
 * feio em público é o que tira a confiança nos OUTROS números da tela, que
 * estão certos.
 *
 * O ritmo simples não tem esse risco: ele não pode explodir, porque é
 * exatamente o que já aconteceu, estendido. No pior caso ele erra como o mês
 * erra — e aí o dono entende o erro sem precisar de explicação.
 *
 * ── HOJE É UM DIA QUE FALTA ─────────────────────────────────────────────────
 * Hoje só vira passado depois da virada (America/Sao_Paulo). Sem isso, no
 * último dia do ciclo a projeção dava exatamente o acumulado, com a barbearia
 * aberta e o dia inteiro pela frente. Como parte do dia já pode estar
 * registrada, o que hoje acrescenta é `max(0, média do dia − já registrado)`.
 *
 * ── A POSIÇÃO É MEDIDA EM DIAS DE TRABALHO ──────────────────────────────────
 * Nunca pelo número do dia do mês. Quem fecha domingo tem 27 dias de trabalho
 * num mês de 31: contar domingo como dia que rende joga a média pra baixo e a
 * projeção junto.
 *
 * ── O QUE ESTA FUNÇÃO NÃO FAZ ───────────────────────────────────────────────
 * Não chama IA, não acessa rede, não lê banco, não usa histórico de outros
 * ciclos. Recebe números, devolve números. E o resultado é SÓ INFORMATIVO:
 * não alimenta premiação, folha, ranking nem meta.
 */

export type Confianca = 'alta' | 'media' | 'baixa'

/**
 * Dias de trabalho decorridos abaixo disto, não se projeta nada.
 *
 * Com um ou dois dias, a projeção é o primeiro dia multiplicado por vinte e
 * poucos — e um sábado forte na abertura do mês viraria uma promessa que a
 * barbearia não tem como cumprir. Melhor não mostrar número nenhum.
 */
export const MIN_DIAS_PARA_PROJETAR = 3

/** Um dia do ciclo, como o modelo precisa enxergar. */
export interface DiaDoCiclo {
  /** A barbearia abre neste dia (calendário de operação). */
  aberto: boolean
  /** Dia da semana: 0 = domingo … 6 = sábado. Mantido para a tela. */
  dow: number
  /** Acumulado em R$ fotografado neste dia; null = sem foto. */
  acumulado: number | null
}

export interface EntradaProjecao {
  /** Acumulado de hoje no ciclo corrente (R$), incluindo o que entrou hoje. */
  atual: number
  /** Todos os dias do ciclo corrente, do primeiro ao último. */
  dias: DiaDoCiclo[]
  /** Índice de HOJE em `dias`. -1 quando hoje está fora do ciclo. */
  indiceHoje: number
}

/**
 * Só existe um método agora. O tipo continua aqui porque a tela desenha a
 * etiqueta a partir dele, e porque um dia pode voltar a ter mais de um — com
 * dado que sustente, desta vez.
 */
export type Metodo = 'ritmo'

export interface Projecao {
  /** Valor esperado de fechamento (R$). */
  esperado: number
  metodo: Metodo
  descricaoMetodo: string
  alerta: string | null
  /** Sempre null: faixa exigia histórico diário que quase ninguém tem. */
  faixa: { conservador: number; otimista: number } | null
  confianca: Confianca
  motivos: string[]
  /** Sempre 0: a projeção não usa mais ciclos anteriores. */
  ciclosUsados: number
  diasSemLancamento: number
  /** Dias de trabalho que ainda faltam, HOJE incluído se hoje abre. */
  diasRestantes: number
  /** true = não resta dia de trabalho; não é mais projeção, é o fechamento. */
  cicloFechado: boolean
  temProjecao: boolean
}

/** Acumulado dia a dia, preenchido pra frente. Acumulado não desce. */
function curvaAbsoluta(dias: DiaDoCiclo[]): number[] {
  const out: number[] = []
  let ultimo = 0
  for (const d of dias) {
    if (d.acumulado != null && d.acumulado > ultimo) ultimo = d.acumulado
    out.push(ultimo)
  }
  return out
}

export const diasDeTrabalho = (dias: DiaDoCiclo[]): number => dias.filter((d) => d.aberto).length

export function projetar(e: EntradaProjecao): Projecao {
  const dias = e.dias
  const iHoje = e.indiceHoje

  // HOJE AINDA NÃO PASSOU: o decorrido é o que ficou ESTRITAMENTE para trás, e
  // o próprio dia de hoje entra nos que faltam.
  const antesDeHoje = iHoje >= 0 ? dias.slice(0, iHoje) : dias
  const deHojeEmDiante = iHoje >= 0 ? dias.slice(iHoje) : []

  const decorridos = diasDeTrabalho(antesDeHoje)
  const restantes = diasDeTrabalho(deHojeEmDiante)

  // Quanto já entrou HOJE: a diferença entre a foto de hoje e a última
  // anterior. Sem foto, assume 0 — e o dia entra inteiro na projeção.
  const curva = curvaAbsoluta(dias)
  const registradoHoje = iHoje >= 0
    ? Math.max(0, (curva[iHoje] ?? 0) - (iHoje > 0 ? curva[iHoje - 1] : 0))
    : 0

  // Dias abertos, até hoje, sem nenhuma foto. Informativo para a tela — não
  // vira alerta, porque não lançar todo dia é o normal da maioria.
  const ateHoje = iHoje >= 0 ? dias.slice(0, iHoje + 1) : dias
  const temAlgumaFoto = ateHoje.some((d) => d.acumulado != null && d.acumulado > 0)
  const diasSemLancamento = temAlgumaFoto
    ? ateHoje.filter((d) => d.aberto && !(d.acumulado != null && d.acumulado > 0)).length
    : 0

  const base = {
    metodo: 'ritmo' as const,
    alerta: null,
    faixa: null,
    ciclosUsados: 0,
    diasSemLancamento,
    diasRestantes: restantes,
  }

  // ── Ciclo sem dia de trabalho restante ──
  // Não há o que projetar: o número final é o próprio acumulado, e a tela
  // troca o rótulo porque chamar isso de "projeção" seria enganoso.
  if (restantes === 0) {
    return {
      ...base, esperado: e.atual, descricaoMetodo: 'ciclo encerrado',
      confianca: 'alta', motivos: ['ciclo encerrado'],
      cicloFechado: true, temProjecao: true,
    }
  }

  // ── Poucos dias para afirmar qualquer coisa ──
  if (decorridos < MIN_DIAS_PARA_PROJETAR || e.atual <= 0) {
    const motivo = e.atual <= 0 ? 'nada lançado ainda' : 'poucos dias pra projetar'
    return {
      ...base, esperado: e.atual, descricaoMetodo: motivo,
      confianca: 'baixa', motivos: [motivo],
      cicloFechado: false, temProjecao: false,
    }
  }

  // ── A conta ──
  const acumAteOntem = Math.max(0, e.atual - registradoHoje)
  const mediaDia = acumAteOntem / decorridos

  let esperadoRestante = 0
  for (let k = 0; k < deHojeEmDiante.length; k++) {
    const d = deHojeEmDiante[k]
    if (!d.aberto) continue
    // Hoje já pode ter rendido parte do que renderia: só o que falta entra.
    esperadoRestante += k === 0 ? Math.max(0, mediaDia - registradoHoje) : mediaDia
  }

  // Nunca abaixo do que JÁ ENTROU.
  const esperado = Math.max(e.atual, e.atual + esperadoRestante)

  const confianca: Confianca = decorridos >= 10 ? 'alta' : decorridos >= 5 ? 'media' : 'baixa'

  return {
    ...base,
    esperado,
    descricaoMetodo: 'se continuar no ritmo',
    confianca,
    motivos: [`${decorridos} ${decorridos === 1 ? 'dia' : 'dias'} de trabalho no ciclo`],
    cicloFechado: false,
    temProjecao: true,
  }
}
