/**
 * BARBERMETA 2.0 · relatório longo lido pelo CÓDIGO, com a "receita" da IA.
 *
 * Quase todo sistema exporta uma linha por atendimento, sempre com as mesmas
 * colunas. Então a IA só olha uma amostra (começo, meio e fim) e diz onde
 * fica cada coluna: data, profissional, item, valor e comissão. O código lê
 * TODAS as linhas com essa receita e a IA ainda separa os nomes dos itens em
 * serviço, produto ou assinatura (uma lista curta).
 *
 * Fica exato (o código não pula nem repete linha), rápido e barato: duas
 * chamadas pequenas, em vez de uma por pedaço do arquivo. Se a receita não
 * cobrir quase todas as linhas com valor, a tela volta para a leitura em
 * partes (arquivoPartes), que funciona com qualquer formato.
 *
 * Puro (sem banco, sem Node): roda no servidor e nos testes.
 * O BarberMeta nunca calcula comissão: só copia a que o relatório mostra.
 */
import { normalizar, type GrupoParte, type ParteLida } from './arquivoPartes'

export interface ReceitaArquivo {
  /** Há linhas de atendimento com número fixo de colunas. */
  ha_tabela: boolean
  /** Quantas colunas tem a linha de atendimento. */
  colunas: number
  /** Posição de cada coluna, começando em 0; -1 quando não existe. */
  col_data: number
  col_profissional: number
  col_item: number
  col_valor: number
  col_comissao: number
  col_tipo: number
  /**
   * Quando o profissional não está numa coluna: o texto que abre a linha de
   * título do grupo ("Profissional:"), ou "*" quando o título é só o nome.
   */
  prefixo_grupo: string
  periodo: string
  aviso: string
}

export type TipoItem = 'servico' | 'produto' | 'assinatura' | 'ignorar'

export interface LinhaLida {
  prof: string
  data: string
  item: string
  tipoCelula: string
  valor: number
  comissao: number | null
}

export interface ResultadoReceita {
  linhas: LinhaLida[]
  /** Fração das linhas com valor em dinheiro que a receita leu (0 a 1). */
  cobertura: number
  /** Até 5 linhas com valor que ficaram de fora (para o aviso). */
  semCobertura: string[]
  /** Nomes de itens que precisam ser separados em serviço/produto/assinatura. */
  itensSemTipo: string[]
}

const SEP = ' | '
const DINHEIRO = /\d[\d.]*,\d{2}\b|\d+\.\d{2}\b/
/** Cobertura mínima para confiar na receita. */
export const COBERTURA_MINIMA = 0.95
export const LINHAS_MINIMAS = 10
const MAX_ITENS = 300

// ─── Amostra ────────────────────────────────────────────────────────────────

/** Começo, meio e fim do arquivo, com o número de cada linha na frente. */
export function amostraDoArquivo(linhas: string[]): string {
  const idx = new Set<number>()
  const pegar = (de: number, n: number) => {
    for (let i = Math.max(0, de); i < Math.min(linhas.length, de + n); i++) idx.add(i)
  }
  pegar(0, 45)
  pegar(Math.floor(linhas.length / 2) - 15, 30)
  pegar(linhas.length - 25, 25)
  const out: string[] = []
  let anterior = -1
  for (const i of Array.from(idx).sort((a, b) => a - b)) {
    if (anterior >= 0 && i !== anterior + 1) out.push('[...]')
    out.push(`${i + 1}: ${linhas[i].slice(0, 300)}`)
    anterior = i
  }
  return out.join('\n')
}

// ─── Células ────────────────────────────────────────────────────────────────

/** "1.234,56", "45,00", "R$ 45", "1234.56" → número; senão null. */
export function lerDinheiro(s: string | undefined): number | null {
  if (s == null) return null
  const t = s.replace(/R\$|\s/g, '')
  if (!t) return null
  if (/^-?\d{1,3}(?:\.\d{3})*,\d{1,2}$|^-?\d+,\d{1,2}$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'))
  if (/^-?\d{1,3}(?:,\d{3})+\.\d{1,2}$|^-?\d+(?:\.\d{1,2})?$/.test(t)) return Number(t.replace(/,/g, ''))
  return null
}

/** Célula de data → "DD/MM/AAAA" ou "DD/MM" (o formato que resolverData lê). */
export function lerData(s: string | undefined): string | null {
  if (!s) return null
  const iso = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`
  const br = /(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(s)
  if (!br) return null
  const d = Number(br[1])
  const m = Number(br[2])
  if (d < 1 || d > 31 || m < 1 || m > 12) return null
  return `${br[1].padStart(2, '0')}/${br[2].padStart(2, '0')}${br[3] ? `/${br[3]}` : ''}`
}

/** Nome do relatório → id de quem é da equipe ('' se não é ninguém). */
export function idDaEquipe(nome: string, equipe: { id: string; nome: string }[]): string {
  const n = normalizar(nome)
  if (!n) return ''
  const lista = equipe.map((p) => ({ id: p.id, n: normalizar(p.nome) }))
  const exato = lista.find((p) => p.n === n)
  if (exato) return exato.id
  const contem = lista.filter((p) => p.n.startsWith(`${n} `) || n.startsWith(`${p.n} `))
  if (contem.length === 1) return contem[0].id
  const palavras = n.split(' ')
  const mesmos = lista.filter((p) => p.n.split(' ')[0] === palavras[0])
  if (mesmos.length !== 1) return ''
  // Mesmo primeiro nome e sobrenomes diferentes: é outra pessoa.
  const deles = mesmos[0].n.split(' ')
  const sobrenomeBate = deles.slice(1).some((s) =>
    palavras.slice(1).some((w) => s === w || (w.length === 1 && s.startsWith(w))))
  if (palavras.length > 1 && deles.length > 1 && !sobrenomeBate) return ''
  return mesmos[0].id
}

function receitaValida(r: ReceitaArquivo): boolean {
  const ok = (c: number, obrigatoria = false) =>
    Number.isInteger(c) && c < r.colunas && (obrigatoria ? c >= 0 : c >= -1)
  // Sem data por linha pode ser um resumo por profissional: vai em partes.
  return Number.isInteger(r.colunas) && r.colunas >= 2 && r.colunas <= 40 &&
    ok(r.col_valor, true) && ok(r.col_data, true) && ok(r.col_profissional) && ok(r.col_item) &&
    ok(r.col_comissao) && ok(r.col_tipo) &&
    (r.col_profissional >= 0 || !!r.prefixo_grupo.trim())
}

const ehTotal = (linha: string) => /^(sub ?)?(total|totais)\b|\btotal geral\b/.test(normalizar(linha))

function escapar(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// ─── Aplicar a receita ──────────────────────────────────────────────────────

/**
 * `completarFim`: em planilha a célula vazia do fim da linha some na
 * exportação (comissão em branco); completa com vazio. Em PDF não dá para
 * saber qual célula faltou, então a linha fica de fora.
 */
export function aplicarReceita(linhas: string[], r: ReceitaArquivo, opts: { completarFim?: boolean } = {}): ResultadoReceita {
  const vazio: ResultadoReceita = { linhas: [], cobertura: 0, semCobertura: [], itensSemTipo: [] }
  if (!r.ha_tabela || !receitaValida(r)) return vazio

  const porGrupo = r.col_profissional < 0
  const soNome = r.prefixo_grupo.trim() === '*'
  const prefixo = soNome ? '' : r.prefixo_grupo.trim()
  const prefixoN = normalizar(prefixo)
  const rePrefixo = prefixo ? new RegExp(`^\\s*${escapar(prefixo)}`, 'i') : null

  // Título só com o nome: não vale a linha que se repete em toda página.
  const repeticoes = new Map<string, number>()
  if (soNome) for (const l of linhas) { const k = normalizar(l); repeticoes.set(k, (repeticoes.get(k) ?? 0) + 1) }

  const lidas: LinhaLida[] = []
  const semCobertura: string[] = []
  let fora = 0
  let atual = ''
  const itens = new Map<string, string>()

  for (const linha of linhas) {
    const celulas = linha.split(SEP).map((c) => c.trim())
    if (opts.completarFim && celulas.length < r.colunas && celulas.length > r.col_valor) {
      while (celulas.length < r.colunas) celulas.push('')
    }
    if (celulas.length === r.colunas) {
      const valor = lerDinheiro(celulas[r.col_valor])
      const data = r.col_data >= 0 ? lerData(celulas[r.col_data]) : ''
      if (valor != null && valor !== 0 && data != null) {
        const prof = r.col_profissional >= 0 ? celulas[r.col_profissional] : atual
        const item = r.col_item >= 0 ? celulas[r.col_item] : ''
        const tipoCelula = r.col_tipo >= 0 ? celulas[r.col_tipo] : ''
        const comissao = r.col_comissao >= 0 ? lerDinheiro(celulas[r.col_comissao]) : null
        lidas.push({ prof, data, item, tipoCelula, valor, comissao })
        if (!tipoDaCelula(tipoCelula) && item) {
          const k = normalizar(item)
          if (k && !itens.has(k)) itens.set(k, item.slice(0, 60))
        }
        continue
      }
    }
    const temDinheiro = DINHEIRO.test(linha)
    if (porGrupo && !temDinheiro && !ehTotal(linha)) {
      if (prefixoN) {
        const n = normalizar(linha)
        if (n === prefixoN || n.startsWith(`${prefixoN} `)) {
          let nome = rePrefixo && rePrefixo.test(linha)
            ? linha.replace(rePrefixo, '')
            : n.split(' ').slice(prefixoN.split(' ').length).join(' ')
          nome = nome.replace(/^[\s:|–—-]+/, '').split(SEP)[0].trim()
          if (nome) atual = nome
          continue
        }
      } else if (soNome) {
        const t = linha.trim()
        if (celulas.length === 1 && t.length >= 3 && t.length <= 60 && !lerData(t) &&
            (repeticoes.get(normalizar(t)) ?? 0) < 3) {
          atual = t
          continue
        }
      }
    }
    if (temDinheiro && !ehTotal(linha)) {
      fora++
      if (semCobertura.length < 5) semCobertura.push(linha.slice(0, 120))
    }
  }

  const total = lidas.length + fora
  return {
    linhas: lidas,
    cobertura: total ? lidas.length / total : 0,
    semCobertura,
    itensSemTipo: Array.from(itens.values()).slice(0, MAX_ITENS),
  }
}

/** A coluna "tipo" do relatório, quando existe, decide sozinha. */
function tipoDaCelula(s: string): TipoItem | null {
  const n = normalizar(s)
  if (!n) return null
  if (/produt/.test(n)) return 'produto'
  if (/assinat|plano|clube|mensalidade|recorren/.test(n)) return 'assinatura'
  if (/servic/.test(n)) return 'servico'
  return null
}

/**
 * Linhas lidas → a mesma estrutura que a leitura em partes devolve, para a
 * tela somar com `juntarPartes` (resumo, curva do mês, totais da casa).
 */
export function parteDaReceita(
  res: ResultadoReceita,
  r: ReceitaArquivo,
  equipe: { id: string; nome: string }[],
  tipos: Map<string, TipoItem>,
): ParteLida {
  const grupos = new Map<string, GrupoParte>()
  const ids = new Map<string, string>()
  for (const l of res.linhas) {
    if (l.valor <= 0) continue
    const tipo = tipoDaCelula(l.tipoCelula) ?? tipos.get(normalizar(l.item)) ?? 'servico'
    if (tipo === 'ignorar') continue
    const nome = l.prof.trim().slice(0, 60) || 'Sem nome'
    let id = ids.get(nome)
    if (id === undefined) { id = idDaEquipe(nome, equipe); ids.set(nome, id) }
    const k = `${id || nome}|${l.data}`
    const g = grupos.get(k) ?? {
      barbeiro_id: id, nome, data: l.data, servicos: [], produtos: [], assinaturas: [], comissoes: [],
    }
    if (tipo === 'produto') g.produtos.push(l.valor)
    else if (tipo === 'assinatura') g.assinaturas.push(l.valor)
    else g.servicos.push(l.valor)
    if (l.comissao != null && l.comissao > 0) g.comissoes.push(l.comissao)
    grupos.set(k, g)
  }
  // O aviso da IA fica de fora: ela viu só uma amostra e confunde mais do que
  // ajuda. O que importa ao dono é se alguma linha com valor não entrou.
  const avisos: string[] = []
  if (res.cobertura < 1 && res.semCobertura.length) {
    const pct = Math.round((1 - res.cobertura) * 1000) / 10
    avisos.push(`${pct}% das linhas com valor não entraram (ex.: "${res.semCobertura[0].slice(0, 60)}"). Confira os totais.`)
  }
  return {
    grupos: Array.from(grupos.values()),
    totais: [],
    total_geral: { faturamento: null, comissao: null, atendimentos: null },
    periodo: r.periodo.slice(0, 60),
    aviso: avisos.filter(Boolean).join(' ').slice(0, 300),
  }
}
