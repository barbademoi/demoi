/**
 * BARBERMETA 2.0 · as contas das telas novas.
 *
 * Puras: recebem números, devolvem números. Não leem banco e não calculam
 * comissão — usam o acumulado que o dono lançou (o mesmo do 1.0) e as metas
 * que ele cadastrou. O que é estimativa diz que é.
 */

export type NomeFaixa = 'bronze' | 'prata' | 'ouro'
export const NOMES_FAIXA: Record<NomeFaixa, string> = { bronze: 'Bronze', prata: 'Prata', ouro: 'Ouro' }

export interface Faixas { bronze: number; prata: number; ouro: number }

export interface SituacaoFaixa {
  temMeta: boolean
  /** Maior faixa já batida. */
  atingida: NomeFaixa | null
  /** Próxima faixa a bater. null = bateu a última (ou sem meta). */
  proxima: { nome: NomeFaixa; alvo: number } | null
  /** Quanto falta para a próxima (0 se não há próxima). */
  falta: number
  /** % da próxima faixa (100 se bateu tudo). */
  pctProxima: number
  /** % da faixa mais alta cadastrada. */
  pctTopo: number
  /** A faixa mais alta cadastrada. */
  topo: { nome: NomeFaixa; alvo: number } | null
  /** Faixas cadastradas (alvo > 0), da menor para a maior. */
  lista: { nome: NomeFaixa; alvo: number }[]
}

/** Em que faixa o valor está e quanto falta para a próxima. */
export function situacaoFaixa(valor: number, f: Partial<Faixas> | null | undefined): SituacaoFaixa {
  const v = Math.max(0, Number(valor) || 0)
  const lista = (['bronze', 'prata', 'ouro'] as NomeFaixa[])
    .map((nome) => ({ nome, alvo: Number(f?.[nome]) || 0 }))
    .filter((x) => x.alvo > 0)
    .sort((a, b) => a.alvo - b.alvo)
  if (lista.length === 0) {
    return { temMeta: false, atingida: null, proxima: null, falta: 0, pctProxima: 0, pctTopo: 0, topo: null, lista }
  }
  const topo = lista[lista.length - 1]
  let atingida: NomeFaixa | null = null
  for (const x of lista) if (v >= x.alvo) atingida = x.nome
  const proxima = lista.find((x) => v < x.alvo) ?? null
  return {
    temMeta: true,
    atingida,
    proxima,
    falta: proxima ? proxima.alvo - v : 0,
    pctProxima: proxima ? (v / proxima.alvo) * 100 : 100,
    pctTopo: (v / topo.alvo) * 100,
    topo,
    lista,
  }
}

/** Quanto por dia de trabalho, para fazer `falta` nos dias que restam. */
export function porDia(falta: number, diasRestantes: number): number {
  if (!(falta > 0) || !(diasRestantes > 0)) return 0
  return falta / diasRestantes
}

export interface DiaCiclo { iso: string; aberto: boolean }

/**
 * Dias de trabalho do ciclo já feitos e os que restam.
 * Hoje conta como FEITO só se já houve lançamento hoje; senão, ainda falta.
 */
export function diasDeTrabalho(dias: DiaCiclo[], indiceHoje: number, lancouHoje: boolean): { total: number; feitos: number; restantes: number } {
  const total = dias.filter((d) => d.aberto).length
  if (indiceHoje < 0) {
    // hoje fora do ciclo: ou já passou inteiro, ou nem começou
    return { total, feitos: total, restantes: 0 }
  }
  let feitos = 0
  for (let i = 0; i < indiceHoje; i++) if (dias[i]?.aberto) feitos++
  if (lancouHoje && dias[indiceHoje]?.aberto) feitos++
  return { total, feitos, restantes: Math.max(0, total - feitos) }
}

/**
 * Curva do acumulado dia a dia de UM barbeiro, a partir das fotos diárias
 * (`lancamentos_diarios.valor`), do dia 0 até `ate` (inclusive). Preenche pra
 * frente: dia sem foto repete o último valor. Acumulado não desce.
 */
export function curvaAcumulada(fotos: Map<string, number>, dias: string[], ate: number): number[] {
  const out: number[] = []
  let ultimo = 0
  for (let i = 0; i <= ate && i < dias.length; i++) {
    const v = fotos.get(dias[i])
    if (v != null && v > ultimo) ultimo = v
    out.push(ultimo)
  }
  return out
}

/** Soma ponto a ponto de várias curvas do mesmo tamanho. */
export function somarCurvas(curvas: number[][]): number[] {
  const n = curvas.reduce((m, c) => Math.max(m, c.length), 0)
  const out = new Array<number>(n).fill(0)
  for (const c of curvas) for (let i = 0; i < c.length; i++) out[i] += c[i]
  return out
}

/**
 * Leva a curva até o total oficial, mantendo a forma. Serve para a casa: as
 * fotos são do valor-base de cada barbeiro (às vezes comissão), e o número da
 * casa é o faturamento. O último ponto bate com o oficial; os do meio são
 * ESTIMATIVA proporcional (a tela avisa).
 */
export function escalarCurva(curva: number[], totalOficial: number): { serie: number[]; medida: boolean } {
  const fim = curva[curva.length - 1] ?? 0
  if (!(fim > 0) || !(totalOficial > 0)) {
    return { serie: curva.map(() => 0), medida: false }
  }
  const k = totalOficial / fim
  const serie = curva.map((v) => v * k)
  serie[serie.length - 1] = totalOficial
  return { serie, medida: true }
}

/** Quanto entrou em cada dia (diferença entre um dia e o anterior). */
export function ganhosDoDia(curva: number[]): number[] {
  return curva.map((v, i) => Math.max(0, v - (i > 0 ? curva[i - 1] : 0)))
}

/**
 * A reta da meta: onde o acumulado precisava estar no FIM de cada dia para
 * chegar no alvo, andando por dias de trabalho (domingo fechado não sobe).
 */
export function retaDaMeta(alvo: number, dias: DiaCiclo[]): number[] {
  const total = dias.filter((d) => d.aberto).length
  if (!(alvo > 0) || dias.length === 0) return dias.map(() => 0)
  if (total === 0) return dias.map((_, i) => (alvo * (i + 1)) / dias.length)
  let feitos = 0
  return dias.map((d) => {
    if (d.aberto) feitos++
    return (alvo * feitos) / total
  })
}

/**
 * Quantos lançamentos seguidos (do mais recente para trás) o barbeiro fechou
 * no ritmo da meta. Só olha os dias que TÊM foto: dia sem lançamento do dono
 * não conta nem quebra (a sequência não pode depender de o dono lançar todo
 * dia). Dia em que ainda não havia nada lançado no mês também não conta.
 */
export function sequenciaNoRitmo(curva: number[], reta: number[], diasComFoto: boolean[]): number {
  let n = 0
  for (let i = curva.length - 1; i >= 0; i--) {
    if (!diasComFoto[i]) continue
    if (!(curva[i] > 0)) break
    if (curva[i] + 0.005 >= (reta[i] ?? 0)) n++
    else break
  }
  return n
}

export interface PosicaoRanking<T> {
  posicao: number
  total: number
  /** Quem está logo acima (null = é o primeiro). */
  acima: { item: T; diferenca: number } | null
  /** Quem está logo abaixo (null = é o último). */
  abaixo: { item: T; diferenca: number } | null
}

/** Posição de `id` num ranking já ordenado do maior para o menor. */
export function posicaoNoRanking<T extends { id: string; valor: number }>(ranking: T[], id: string): PosicaoRanking<T> | null {
  const i = ranking.findIndex((r) => r.id === id)
  if (i < 0) return null
  const eu = ranking[i]
  const acima = i > 0 ? { item: ranking[i - 1], diferenca: Math.max(0, ranking[i - 1].valor - eu.valor) } : null
  const abaixo = i < ranking.length - 1 ? { item: ranking[i + 1], diferenca: Math.max(0, eu.valor - ranking[i + 1].valor) } : null
  return { posicao: i + 1, total: ranking.length, acima, abaixo }
}

/**
 * Situação do ritmo de hoje: o acumulado contra onde ele deveria estar para
 * a faixa `alvo`. razao < 1 = atrás do ritmo.
 */
export function ritmoAteHoje(valor: number, alvo: number, feitos: number, total: number): { esperado: number; razao: number } {
  if (!(alvo > 0) || !(total > 0)) return { esperado: 0, razao: 1 }
  const esperado = (alvo * feitos) / total
  if (!(esperado > 0)) return { esperado: 0, razao: 1 }
  return { esperado, razao: valor / esperado }
}

/** Dias de trabalho próprios do barbeiro, proporcionais ao calendário da casa. */
export function diasDoBarbeiro(
  calendario: { total: number; feitos: number; restantes: number },
  diasTrabalhoMes: number | null | undefined,
): { total: number; feitos: number; restantes: number } {
  const proprio = Number(diasTrabalhoMes) || 0
  if (!(proprio > 0) || !(calendario.total > 0) || proprio === calendario.total) return calendario
  const k = proprio / calendario.total
  return { total: proprio, feitos: calendario.feitos * k, restantes: calendario.restantes * k }
}
