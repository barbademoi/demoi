/**
 * BARBERMETA 2.0 · relatório longo do sistema de gestão (uma linha por
 * atendimento, 30+ páginas), lido em partes.
 *
 * Primeiro o servidor tenta a receita (arquivoReceita: o código lê as
 * linhas, exato e barato). Esta leitura em partes é o caminho de quando a
 * receita não serve; `juntarPartes` soma os dois casos.
 *
 * ── POR QUE EM PARTES, E POR QUE O CÓDIGO SOMA ─────────────────────────────
 * A IA erra ao somar centenas de linhas, mas copia valores muito bem. Então:
 *   1. `dividirEmPartes` corta o texto em pedaços de ~170 linhas. Cada pedaço
 *      leva o cabeçalho do relatório e, quando o relatório é agrupado por
 *      profissional, o nome do grupo em que o pedaço começa.
 *   2. A tela manda cada pedaço para /api/bm2/ler-parte. A IA devolve, por
 *      profissional e por dia, a LISTA dos valores de cada linha (serviços,
 *      produtos, assinaturas e comissão que o próprio relatório mostra).
 *   3. `juntarPartes` soma tudo aqui, confere com as linhas de total que o
 *      relatório já traz e monta o lançamento, o resumo e a curva do mês.
 *
 * Puro (sem banco, sem Node): roda na tela e nos testes.
 * O BarberMeta nunca calcula comissão: a comissão só entra quando o
 * relatório mostra o valor de cada linha ou o total.
 */
import type { CamposUsados, ItemLido, LeituraLancamento } from './ia'

export const LINHAS_POR_PARTE = 170
export const CHARS_POR_PARTE = 11_000
/** Uns 150 páginas. */
export const MAX_PARTES = 45

// ─── 1. Dividir ──────────────────────────────────────────────────────────────

export interface PlanoPartes {
  cabecalho: string
  partes: { texto: string; contexto: string }[]
}

export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const DINHEIRO = /\d[\d.]*,\d{2}\b|\d+\.\d{2}\b/
const PALAVRA_GRUPO = /\b(profissional|barbeiro|colaborador|funcionario|atendente)\b/

/**
 * Linha que abre o grupo de um profissional ("Profissional: PEDRO", ou só o
 * nome numa linha): curta, sem valor em dinheiro e com o primeiro nome de
 * alguém da equipe (ou a palavra "profissional").
 */
function ehCabecalhoDeGrupo(linha: string, primeirosNomes: Set<string>): boolean {
  if (DINHEIRO.test(linha)) return false
  const n = normalizar(linha)
  const palavras = n.split(' ').filter(Boolean)
  if (palavras.length === 0 || palavras.length > 8) return false
  if (/\btotal\b/.test(n)) return false
  if (PALAVRA_GRUPO.test(n) && palavras.length >= 2 && !/\|/.test(linha)) return true
  return palavras.some((p) => primeirosNomes.has(p)) && linha.split('|').length <= 2
}

export function dividirEmPartes(linhas: string[], nomesEquipe: string[]): PlanoPartes {
  const primeirosNomes = new Set(
    nomesEquipe.map((n) => normalizar(n).split(' ')[0]).filter((p) => p && p.length >= 3),
  )
  const cabecalho = linhas.slice(0, 6).join('\n').slice(0, 800)
  const partes: PlanoPartes['partes'] = []
  let atual: string[] = []
  let tamanho = 0
  let grupoAntes = ''
  let grupoAgora = ''

  const fechar = () => {
    if (atual.length) partes.push({ texto: atual.join('\n'), contexto: grupoAntes })
    atual = []
    tamanho = 0
    grupoAntes = grupoAgora
  }

  for (const l of linhas) {
    if (atual.length >= LINHAS_POR_PARTE || tamanho + l.length > CHARS_POR_PARTE) fechar()
    atual.push(l)
    tamanho += l.length + 1
    if (ehCabecalhoDeGrupo(l, primeirosNomes)) grupoAgora = l.slice(0, 120)
  }
  fechar()
  return { cabecalho, partes }
}

// ─── 2. O que volta de cada parte ────────────────────────────────────────────

export interface GrupoParte {
  /** '' = não está na equipe. */
  barbeiro_id: string
  nome: string
  /** "DD/MM" ou "DD/MM/AAAA"; '' quando a linha não tem data. */
  data: string
  servicos: number[]
  produtos: number[]
  assinaturas: number[]
  comissoes: number[]
}

export interface TotalParte {
  barbeiro_id: string
  nome: string
  faturamento: number | null
  comissao: number | null
  atendimentos: number | null
}

export interface ParteLida {
  grupos: GrupoParte[]
  totais: TotalParte[]
  total_geral: { faturamento: number | null; comissao: number | null; atendimentos: number | null }
  periodo: string
  aviso: string
}

// ─── 3. Juntar ───────────────────────────────────────────────────────────────

export interface ResumoBarbeiro {
  barbeiro_id: string
  nome: string
  servicos: number
  produtos: number
  assinaturas: number
  /** Soma das comissões linha a linha (null se o relatório não tem comissão). */
  comissao: number | null
  /** Linhas de serviço (cada uma conta como um atendimento). */
  linhasServico: number
  /** Total que o próprio relatório escreve para ele, se houver. */
  totalEscrito: number | null
  /** Dias com movimento. */
  dias: number
}

export interface ResumoArquivo {
  periodo: string
  /** Valores copiados (linhas de atendimento e venda). */
  linhas: number
  barbeiros: ResumoBarbeiro[]
  /** Nomes que não estão na equipe, com o total deles. */
  fora: { nome: string; valor: number }[]
  totalGeral: number | null
  /** Parte das linhas com data que caem fora do mês do lançamento (0 a 1). */
  foraDoMes: number
  somouProdutos: boolean
}

export interface PontoDiario { data: string; acumulado: number }
export interface DiarioBarbeiro { barbeiro_id: string; pontos: PontoDiario[] }

export interface ArquivoJuntado {
  leitura: LeituraLancamento
  resumo: ResumoArquivo
  /** Acumulado do valor-base por dia, para a curva do mês. */
  diario: DiarioBarbeiro[]
}

const cent = (v: number) => Math.round(v * 100) / 100
const soma = (xs: number[]) => cent(xs.reduce((a, b) => a + (Number.isFinite(b) && b > 0 ? b : 0), 0))
const positivos = (xs: unknown): number[] =>
  Array.isArray(xs) ? xs.map(Number).filter((n) => Number.isFinite(n) && n > 0 && n < 1_000_000) : []
const valorOuNulo = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : NaN
  return Number.isFinite(n) && n > 0 ? cent(n) : null
}
const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * "DD/MM" ou "DD/MM/AAAA" → "AAAA-MM-DD", escolhendo o ano que cai dentro do
 * mês do lançamento (o ciclo pode cruzar a virada do ano).
 */
export function resolverData(
  data: string,
  ciclo: { inicioIso: string; fimIso: string } | null,
  anoRef: number,
): { iso: string; dentro: boolean } | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec((data ?? '').trim())
  if (!m) return null
  const dia = Number(m[1])
  const mes = Number(m[2])
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null
  const iso = (a: number) => `${a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
  if (m[3]) {
    const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    const d = iso(a)
    return { iso: d, dentro: !ciclo || (d >= ciclo.inicioIso && d <= ciclo.fimIso) }
  }
  for (const a of [anoRef, anoRef + 1, anoRef - 1]) {
    const d = iso(a)
    if (!ciclo || (d >= ciclo.inicioIso && d <= ciclo.fimIso)) return { iso: d, dentro: true }
  }
  return { iso: iso(anoRef), dentro: false }
}

export function juntarPartes(
  partes: ParteLida[],
  opts: {
    equipe: { id: string; nome: string }[]
    campos: CamposUsados
    somarProdutos: boolean
    ciclo: { inicioIso: string; fimIso: string } | null
    anoRef: number
    /** Pontos da curva só até hoje. */
    hojeIso: string
  },
): ArquivoJuntado {
  const ids = new Set(opts.equipe.map((p) => p.id))
  const nomePor = new Map(opts.equipe.map((p) => [p.id, p.nome]))

  type Acc = {
    servicos: number[]; produtos: number[]; assinaturas: number[]; comissoes: number[]
    porDia: Map<string, { fat: number; com: number }>
    totalFat: number | null; totalCom: number | null; totalAtend: number | null
  }
  const acc = new Map<string, Acc>()
  const novo = (): Acc => ({
    servicos: [], produtos: [], assinaturas: [], comissoes: [],
    porDia: new Map(), totalFat: null, totalCom: null, totalAtend: null,
  })
  const fora = new Map<string, number>()
  let foraServicos = 0
  let linhas = 0
  let comData = 0
  let foraDoMes = 0
  let totalGeralFat: number | null = null
  let totalGeralCom: number | null = null
  let totalGeralAtend: number | null = null
  const periodos: string[] = []
  const avisos: string[] = []

  for (const parte of partes) {
    if (parte.periodo?.trim()) periodos.push(parte.periodo.trim())
    if (parte.aviso?.trim()) avisos.push(parte.aviso.trim())
    const g = parte.total_geral
    totalGeralFat = Math.max(totalGeralFat ?? 0, valorOuNulo(g?.faturamento) ?? 0) || null
    totalGeralCom = Math.max(totalGeralCom ?? 0, valorOuNulo(g?.comissao) ?? 0) || null
    totalGeralAtend = Math.max(totalGeralAtend ?? 0, valorOuNulo(g?.atendimentos) ?? 0) || null

    for (const grp of parte.grupos ?? []) {
      const serv = positivos(grp.servicos)
      const prod = positivos(grp.produtos)
      const assin = positivos(grp.assinaturas)
      const com = positivos(grp.comissoes)
      const n = serv.length + prod.length + assin.length
      linhas += n
      if (!ids.has(grp.barbeiro_id)) {
        const nome = String(grp.nome ?? '').trim().slice(0, 60) || 'Sem nome'
        fora.set(nome, cent((fora.get(nome) ?? 0) + soma(serv) + soma(prod) + soma(assin)))
        foraServicos += serv.length
        continue
      }
      const a = acc.get(grp.barbeiro_id) ?? novo()
      acc.set(grp.barbeiro_id, a)
      a.servicos.push(...serv)
      a.produtos.push(...prod)
      a.assinaturas.push(...assin)
      a.comissoes.push(...com)

      const d = resolverData(grp.data, opts.ciclo, opts.anoRef)
      if (d) {
        comData += n
        if (!d.dentro) foraDoMes += n
        else {
          const dia = a.porDia.get(d.iso) ?? { fat: 0, com: 0 }
          dia.fat += soma(serv) + soma(assin) + (opts.somarProdutos ? soma(prod) : 0)
          dia.com += soma(com)
          a.porDia.set(d.iso, dia)
        }
      }
    }

    for (const t of parte.totais ?? []) {
      if (!ids.has(t.barbeiro_id)) continue
      const a = acc.get(t.barbeiro_id) ?? novo()
      acc.set(t.barbeiro_id, a)
      // A mesma linha de total pode aparecer de novo (subtotal de página):
      // fica a maior, que é a do período inteiro.
      const f = valorOuNulo(t.faturamento)
      const c = valorOuNulo(t.comissao)
      const at = valorOuNulo(t.atendimentos)
      if (f != null) a.totalFat = Math.max(a.totalFat ?? 0, f)
      if (c != null) a.totalCom = Math.max(a.totalCom ?? 0, c)
      if (at != null) a.totalAtend = Math.max(a.totalAtend ?? 0, Math.round(at))
    }
  }

  const resumoBarbeiros: ResumoBarbeiro[] = []
  const itens: ItemLido[] = []
  const diario: DiarioBarbeiro[] = []
  const alertas: string[] = []

  for (const p of opts.equipe) {
    const a = acc.get(p.id)
    if (!a) continue
    const serv = soma(a.servicos)
    const prod = soma(a.produtos)
    const assin = soma(a.assinaturas)
    const comLinhas = a.comissoes.length ? soma(a.comissoes) : null
    const fatLinhas = cent(serv + assin + (opts.somarProdutos ? prod : 0))
    const nome = nomePor.get(p.id) ?? ''

    // Faturamento: o total que o relatório escreve vale mais que a soma (é o
    // número do sistema). Só não dá para usar quando os produtos ficam de fora.
    let faturamento: number | null = fatLinhas > 0 ? fatLinhas : null
    let como = `somei ${a.servicos.length + a.assinaturas.length + (opts.somarProdutos ? a.produtos.length : 0)} linhas`
    if (a.totalFat != null && opts.somarProdutos) {
      faturamento = a.totalFat
      const dif = fatLinhas > 0 ? Math.abs(a.totalFat - fatLinhas) / a.totalFat : 1
      como = 'total do relatório'
      if (fatLinhas > 0 && dif > 0.02) {
        como = `total do relatório; a soma das linhas deu R$ ${brl(fatLinhas)}`
        alertas.push(nome.split(' ')[0])
      }
    }
    let comissao: number | null = comLinhas
    if (a.totalCom != null) comissao = a.totalCom
    const atendimentos = a.totalAtend ?? (a.servicos.length || null)

    itens.push({
      barbeiro_id: p.id,
      nome_lido: nome,
      faturamento: opts.campos.faturamento ? faturamento : null,
      comissao: opts.campos.comissao ? comissao : null,
      atendimentos,
      como: como.slice(0, 140),
    })

    resumoBarbeiros.push({
      barbeiro_id: p.id,
      nome,
      servicos: serv,
      produtos: prod,
      assinaturas: assin,
      comissao: comLinhas,
      linhasServico: a.servicos.length,
      totalEscrito: a.totalFat,
      dias: a.porDia.size,
    })

    // Curva do mês: acumulado do valor-base, dia a dia, só até hoje.
    const usaCom = opts.campos.principal === 'comissao'
    if (!usaCom || a.comissoes.length) {
      let acumulado = 0
      const pontos: PontoDiario[] = []
      for (const [data, v] of Array.from(a.porDia.entries()).sort(([x], [y]) => (x < y ? -1 : 1))) {
        if (data > opts.hojeIso) break
        acumulado = cent(acumulado + (usaCom ? v.com : v.fat))
        if (acumulado > 0) pontos.push({ data, acumulado })
      }
      if (pontos.length) diario.push({ barbeiro_id: p.id, pontos })
    }
  }

  const somaEquipe = cent(itens.reduce((t, i) => t + (i.faturamento ?? 0), 0) + Array.from(fora.values()).reduce((t, v) => t + v, 0))
  const totalGeral = opts.somarProdutos ? totalGeralFat : null
  const atendCasa = totalGeralAtend ?? (itens.reduce((t, i) => t + (i.atendimentos ?? 0), 0) + foraServicos || null)

  const fracaoFora = comData > 0 ? foraDoMes / comData : 0
  const periodo = periodos[0] ?? ''
  const aviso = [
    fracaoFora > 0.3 ? `Este relatório parece ser de outro período${periodo ? ` (${periodo})` : ''}, não do mês do lançamento. Confira antes de colocar.` : '',
    alertas.length ? `O total do relatório e a soma das linhas não bateram para ${alertas.slice(0, 3).join(', ')}. Usei o total do relatório; confira.` : '',
    avisos[0] ?? '',
  ].filter(Boolean).join(' ').slice(0, 300)

  const resumo: ResumoArquivo = {
    periodo,
    linhas,
    barbeiros: resumoBarbeiros,
    fora: Array.from(fora.entries()).map(([nome, valor]) => ({ nome, valor })).sort((x, y) => y.valor - x.valor).slice(0, 10),
    totalGeral,
    foraDoMes: Math.round(fracaoFora * 100) / 100,
    somouProdutos: opts.somarProdutos,
  }

  return {
    leitura: {
      itens,
      casa: {
        faturamento: totalGeral ?? (somaEquipe > 0 ? somaEquipe : null),
        atendimentos: atendCasa,
      },
      nao_entendi: resumo.fora.map((f) => `${f.nome} (R$ ${brl(f.valor)})`),
      aviso,
    },
    resumo,
    diario,
  }
}
