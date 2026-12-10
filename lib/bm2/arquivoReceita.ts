/**
 * BARBERMETA 2.0 · relatório longo lido pelo CÓDIGO, com a "receita" da IA.
 *
 * Quase todo sistema exporta uma linha por atendimento, sempre com as mesmas
 * colunas. A receita diz onde fica cada coluna (data, hora, profissional,
 * item, valor, comissão, cliente). Primeiro ela sai do próprio cabeçalho da
 * tabela, sem IA (`receitaPeloCabecalho`); se não der, a IA olha uma amostra
 * (começo, meio e fim). O código lê TODAS as linhas com a receita e, quando
 * o relatório não diz o tipo, a IA separa os nomes dos itens em serviço,
 * produto ou assinatura (uma lista curta).
 *
 * Fica exato (o código não pula nem repete linha), rápido e barato: no
 * máximo duas chamadas pequenas, em vez de uma por pedaço do arquivo. Se a receita não
 * cobrir quase todas as linhas com valor, a tela volta para a leitura em
 * partes (arquivoPartes), que funciona com qualquer formato.
 *
 * Puro (sem banco, sem Node): roda no servidor e nos testes.
 * O BarberMeta nunca calcula comissão: só copia a que o relatório mostra.
 */
import { normalizar, type GrupoParte, type ParteLida } from './arquivoPartes'

/** Um formato de linha de atendimento (o relatório pode ter mais de um). */
export interface FormatoLinha {
  /** Quantas colunas tem a linha. */
  colunas: number
  /** Posição de cada coluna, começando em 0; -1 quando não existe. */
  col_data: number
  col_hora: number
  col_profissional: number
  col_item: number
  col_valor: number
  col_comissao: number
  col_tipo: number
  col_cliente: number
  /** Todo item deste formato é deste tipo ('' quando a linha não diz). */
  tipo: '' | 'servico' | 'produto' | 'assinatura'
}

export interface ReceitaArquivo {
  /** Há linhas de atendimento com número fixo de colunas. */
  ha_tabela: boolean
  /** Ex.: uma tabela de serviços com 6 colunas e outra de produtos com 5. */
  formatos: FormatoLinha[]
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
  /** O que o próprio relatório diz (coluna tipo, formato ou seção); null = falta separar pelo nome. */
  tipo: TipoItem | null
  /** 0 na visita sem valor (ex.: "assinatura" no lugar do valor: cliente do clube). */
  valor: number
  comissao: number | null
  /** Hora e cliente: junta as linhas da mesma visita ('' quando o relatório não mostra). */
  visita: string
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

/**
 * Célula de data → "DD/MM/AAAA" ou "DD/MM" (o formato que resolverData lê).
 * A data tem de abrir a célula: "1.090,50" não é 01/09.
 */
export function lerData(s: string | undefined): string | null {
  if (!s) return null
  const t = s.trim()
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(t)
  if (iso) return `${iso[3].padStart(2, '0')}/${iso[2].padStart(2, '0')}/${iso[1]}`
  const br = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?![\d,])/.exec(t)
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

function formatoValido(f: FormatoLinha): boolean {
  if (!f || typeof f !== 'object') return false
  const ok = (c: number, obrigatoria = false) =>
    Number.isInteger(c) && c < f.colunas && (obrigatoria ? c >= 0 : c >= -1)
  return Number.isInteger(f.colunas) && f.colunas >= 2 && f.colunas <= 40 &&
    ok(f.col_valor, true) && ok(f.col_data, true) && ok(f.col_hora) && ok(f.col_profissional) &&
    ok(f.col_item) && ok(f.col_comissao) && ok(f.col_tipo) && ok(f.col_cliente) &&
    ['', 'servico', 'produto', 'assinatura'].includes(f.tipo)
}

/** Formatos válidos, um por número de colunas. */
function formatosDaReceita(r: ReceitaArquivo): Map<number, FormatoLinha> {
  const m = new Map<number, FormatoLinha>()
  for (const f of r.formatos ?? []) {
    if (!formatoValido(f)) continue
    const ja = m.get(f.colunas)
    if (!ja) m.set(f.colunas, { ...f })
    // Dois formatos do mesmo tamanho: quem decide o tipo é a seção do relatório.
    else if (ja.tipo !== f.tipo) ja.tipo = ''
  }
  return m
}

const ehTotal = (linha: string) => /^(sub ?)?(total|totais)\b|\btotal geral\b/.test(normalizar(linha))

/** Título de seção ("Serviços", "Produtos"): diz o tipo das linhas que vêm depois. */
function secaoDaLinha(linha: string): TipoItem | undefined {
  const n = normalizar(linha)
  if (/^(servicos?|procedimentos?)( realizados?| prestados?)?$/.test(n)) return 'servico'
  if (/^(produtos?|vendas? de produtos?|produtos? vendidos?)$/.test(n)) return 'produto'
  if (/^(assinaturas?|planos?|clube|mensalidades?|pacotes?)$/.test(n)) return 'assinatura'
  return undefined
}

/** Linha sozinha que é título do relatório, não nome de profissional. */
const ehTitulo = (linha: string) =>
  /^(aba|detalhes|resumo|relatorio|periodo|pagina|faturamento|forma|formas|total|subtotal|data|agenda|comissoes?|atendimentos|vendas|barbearia)\b/
    .test(normalizar(linha))

function escapar(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** "Período: 01-12-2026 a 09-12-2026" → "01-12-2026 a 09-12-2026". */
export function periodoDoTexto(linhas: string[]): string {
  const re = /(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\s*(?:a|até|ate|à|-|–)\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i
  for (const l of linhas.slice(0, 12)) {
    const m = re.exec(l)
    if (m) return `${m[1]} a ${m[2]}`
  }
  return ''
}

// ─── Receita pelo cabeçalho (sem IA) ────────────────────────────────────────

type Coluna = 'col_data' | 'col_hora' | 'col_comissao' | 'col_profissional' | 'col_cliente' | 'col_tipo' | 'col_item' | 'col_valor'

const COLUNAS: [Coluna, RegExp][] = [
  ['col_data', /^data\b/],
  ['col_hora', /^(hora|horario)\b/],
  ['col_comissao', /comiss/],
  ['col_profissional', /^(profissional|barbeiro|colaborador|funcionario|atendente|vendedor|responsavel)\b/],
  ['col_cliente', /^cliente/],
  ['col_tipo', /^(tipo|categoria)\b/],
  ['col_item', /^(servicos?|produtos?|item|itens|descricao|procedimentos?)\b/],
  ['col_valor', /^(valor|preco|vlr|total|bruto)\b/],
]

/**
 * Quase todo relatório escreve o cabeçalho da tabela ("Data | Hora | Valor |
 * Serviço | Cliente"). Dele sai a receita sem gastar IA. Cada cabeçalho com
 * data e valor vira um formato (serviços com 6 colunas, produtos com 5...).
 */
export function receitaPeloCabecalho(linhas: string[]): ReceitaArquivo | null {
  const formatos: FormatoLinha[] = []
  const vistos = new Set<string>()
  for (const linha of linhas) {
    if (DINHEIRO.test(linha)) continue
    const brutas = linha.split(SEP)
    if (brutas.length < 3 || brutas.length > 40 || brutas.some((c) => lerData(c))) continue
    const cel = brutas.map((c) => normalizar(c))
    const chave = cel.join('|')
    if (vistos.has(chave)) continue
    vistos.add(chave)
    const pos: Record<Coluna, number> = {
      col_data: -1, col_hora: -1, col_comissao: -1, col_profissional: -1,
      col_cliente: -1, col_tipo: -1, col_item: -1, col_valor: -1,
    }
    let tipo: FormatoLinha['tipo'] = ''
    let achadas = 0
    // Mais de uma coluna de valor ("Valor unit." e "Total"): fica a do total.
    let notaValor = -1
    cel.forEach((c, i) => {
      for (const [campo, re] of COLUNAS) {
        if (!re.test(c)) continue
        // "Comissão (%)" e "Taxa" não são dinheiro.
        if (/%|percent|porcent/.test(brutas[i].toLowerCase()) || /\b(percentual|porcentagem)\b/.test(c)) break
        if (campo === 'col_valor') {
          if (/liquid|desconto|taxa/.test(c)) break
          const nota = /total|cobrado|final|bruto|pago/.test(c) ? 2 : /unit/.test(c) ? 0 : 1
          if (nota > notaValor) {
            if (pos.col_valor < 0) achadas++
            pos.col_valor = i
            notaValor = nota
          }
          break
        }
        if (pos[campo] < 0) {
          pos[campo] = i
          achadas++
          if (campo === 'col_item') {
            const s = /servic|procediment/.test(c)
            const p = /produt/.test(c)
            tipo = s && !p ? 'servico' : p && !s ? 'produto' : ''
          }
        }
        break
      }
    })
    if (pos.col_data >= 0 && pos.col_valor >= 0 && achadas >= 3) formatos.push({ colunas: cel.length, ...pos, tipo })
  }
  if (formatos.length === 0) return null
  let prefixo = ''
  if (formatos.some((f) => f.col_profissional < 0)) {
    const m = linhas.map((l) => /^\s*(profissional|barbeiro|colaborador|funcion[aá]rio|atendente)\s*:/i.exec(l)).find(Boolean)
    prefixo = m ? m[0].trim() : '*'
  }
  return { ha_tabela: true, formatos, prefixo_grupo: prefixo, periodo: periodoDoTexto(linhas), aviso: '' }
}

// ─── Aplicar a receita ──────────────────────────────────────────────────────

/** Linhas com valor antes da primeira linha lida que não contam (capa, quadro de resumo). */
const MAX_LINHAS_CAPA = 40

/**
 * `completarFim`: em planilha a célula vazia do fim da linha some na
 * exportação (comissão em branco); completa com vazio. Em PDF não dá para
 * saber qual célula faltou, então a linha fica de fora.
 * `equipe`: o título só com o nome vale mesmo repetido em toda página, se
 * for de alguém da equipe.
 */
export function aplicarReceita(
  linhas: string[],
  r: ReceitaArquivo,
  opts: { completarFim?: boolean; equipe?: { id: string; nome: string }[] } = {},
): ResultadoReceita {
  const vazio: ResultadoReceita = { linhas: [], cobertura: 0, semCobertura: [], itensSemTipo: [] }
  const formatos = formatosDaReceita(r)
  if (!r.ha_tabela || formatos.size === 0) return vazio
  const lista = Array.from(formatos.values()).sort((a, b) => a.colunas - b.colunas)

  const porGrupo = lista.some((f) => f.col_profissional < 0)
  const soNome = r.prefixo_grupo.trim() === '*'
  const prefixo = soNome ? '' : r.prefixo_grupo.trim()
  if (porGrupo && !soNome && !prefixo) return vazio
  const prefixoN = normalizar(prefixo)
  const rePrefixo = prefixo ? new RegExp(`^\\s*${escapar(prefixo)}`, 'i') : null

  // Título só com o nome: a linha que se repete em toda página não vale (a
  // não ser que seja o nome de alguém da equipe).
  const repeticoes = new Map<string, number>()
  if (soNome) for (const l of linhas) { const k = normalizar(l); repeticoes.set(k, (repeticoes.get(k) ?? 0) + 1) }

  const lidas: LinhaLida[] = []
  const semCobertura: string[] = []
  let comValor = 0
  let fora = 0
  let capa = 0
  let atual = ''
  let secao: TipoItem | null = null
  const itens = new Map<string, string>()

  const formatoDe = (cel: string[]): FormatoLinha | null => {
    const f = formatos.get(cel.length)
    if (f) return f
    if (!opts.completarFim) return null
    const g = lista.find((x) => x.colunas > cel.length && cel.length > x.col_valor && cel.length > x.col_data)
    if (g) while (cel.length < g.colunas) cel.push('')
    return g ?? null
  }

  for (const linha of linhas) {
    const celulas = linha.split(SEP).map((c) => c.trim())
    const f = formatoDe(celulas)
    if (f) {
      const data = lerData(celulas[f.col_data])
      const celValor = celulas[f.col_valor] ?? ''
      const valor = lerDinheiro(celValor)
      // "R$ 0,00" ou palavra no lugar do valor ("assinatura", "cortesia"):
      // visita sem valor (cliente do clube). Conta como atendimento.
      const semValor = valor == null && /^[^\d]{3,30}$/.test(celValor)
      if (data && (valor != null || semValor)) {
        const prof = f.col_profissional >= 0 ? celulas[f.col_profissional] : atual
        const item = f.col_item >= 0 ? celulas[f.col_item] : ''
        const tipoCel = f.col_tipo >= 0 ? tipoDaCelula(celulas[f.col_tipo]) : null
        // A seção ("Serviços", "Produtos") vale mais que o formato: a linha de
        // serviço sem o nome do item fica do tamanho da linha de produto.
        const conflito = !!(secao && f.tipo && secao !== f.tipo)
        const tipo = tipoCel ?? secao ?? (f.tipo || null)
        const hora = f.col_hora >= 0 ? celulas[f.col_hora] : ''
        const cliente = f.col_cliente >= 0 ? normalizar(celulas[f.col_cliente]) : ''
        lidas.push({
          prof, data, item, tipo,
          valor: valor ?? 0,
          comissao: f.col_comissao >= 0 ? lerDinheiro(celulas[f.col_comissao]) : null,
          visita: conflito || (!hora && !cliente) ? '' : `${hora}|${cliente}`,
        })
        if (valor != null) {
          comValor++
          if (!tipo && item) {
            const k = normalizar(item)
            if (k && !itens.has(k)) itens.set(k, item.slice(0, 60))
          }
        }
        continue
      }
    }
    const temDinheiro = DINHEIRO.test(linha)
    if (!temDinheiro && celulas.length === 1) {
      const s = secaoDaLinha(linha)
      if (s) { secao = s; continue }
    }
    if (porGrupo && !temDinheiro && !ehTotal(linha)) {
      if (prefixoN) {
        const n = normalizar(linha)
        if (n === prefixoN || n.startsWith(`${prefixoN} `)) {
          let nome = rePrefixo && rePrefixo.test(linha)
            ? linha.replace(rePrefixo, '')
            : n.split(' ').slice(prefixoN.split(' ').length).join(' ')
          nome = nome.replace(/^[\s:|–—-]+/, '').split(SEP)[0].trim()
          if (nome) {
            if (nome !== atual) secao = null
            atual = nome
          }
          continue
        }
      } else if (soNome) {
        const t = linha.trim()
        if (celulas.length === 1 && t.length >= 2 && t.length <= 60 && !lerData(t) && !/^\d/.test(t) && !ehTitulo(t)) {
          const daEquipe = !!opts.equipe && !!idDaEquipe(t, opts.equipe)
          if (daEquipe || (repeticoes.get(normalizar(t)) ?? 0) < 3) {
            if (t !== atual) secao = null
            atual = t
            continue
          }
        }
      }
    }
    if (temDinheiro && !ehTotal(linha)) {
      if (comValor === 0 && capa < MAX_LINHAS_CAPA) { capa++; continue }
      fora++
      if (semCobertura.length < 5) semCobertura.push(linha.slice(0, 120))
    }
  }

  const total = comValor + fora
  return {
    linhas: lidas,
    cobertura: total ? comValor / total : 0,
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
  const grupos = new Map<string, { g: GrupoParte; visitas: Set<string> }>()
  const ids = new Map<string, string>()
  const contaVisitas = res.linhas.some((l) => l.visita)
  for (const l of res.linhas) {
    if (l.valor < 0) continue
    const tipo = l.tipo ?? tipos.get(normalizar(l.item)) ?? 'servico'
    if (tipo === 'ignorar') continue
    const nome = l.prof.trim().slice(0, 60) || 'Sem nome'
    let id = ids.get(nome)
    if (id === undefined) { id = idDaEquipe(nome, equipe); ids.set(nome, id) }
    const k = `${id || nome}|${l.data}`
    const e = grupos.get(k) ?? {
      g: { barbeiro_id: id, nome, data: l.data, servicos: [], produtos: [], assinaturas: [], comissoes: [] },
      visitas: new Set<string>(),
    }
    if (l.valor > 0) {
      if (tipo === 'produto') e.g.produtos.push(l.valor)
      else if (tipo === 'assinatura') e.g.assinaturas.push(l.valor)
      else e.g.servicos.push(l.valor)
    }
    if (l.comissao != null && l.comissao > 0) e.g.comissoes.push(l.comissao)
    // Produto vendido não é atendimento.
    if (l.visita && tipo !== 'produto') e.visitas.add(l.visita)
    grupos.set(k, e)
  }
  // O aviso da IA fica de fora: ela viu só uma amostra e confunde mais do que
  // ajuda. O que importa ao dono é se alguma linha com valor não entrou.
  const avisos: string[] = []
  if (res.cobertura < 1 && res.semCobertura.length) {
    const pct = Math.round((1 - res.cobertura) * 1000) / 10
    avisos.push(`${pct}% das linhas com valor não entraram (ex.: "${res.semCobertura[0].slice(0, 60)}"). Confira os totais.`)
  }
  return {
    grupos: Array.from(grupos.values()).map(({ g, visitas }) => (contaVisitas ? { ...g, visitas: visitas.size } : g)),
    totais: [],
    total_geral: { faturamento: null, comissao: null, atendimentos: null },
    periodo: r.periodo.slice(0, 60),
    aviso: avisos.filter(Boolean).join(' ').slice(0, 300),
  }
}
