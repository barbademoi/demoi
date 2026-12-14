/**
 * BARBERMETA 2.0 · o quadro de resumo do relatório em PDF (começo do arquivo).
 *
 * Muitos sistemas abrem o relatório com um quadro por profissional: serviços,
 * produtos, assinaturas, total bruto e comissão. Na Agenda Serviço ele vem
 * deitado (um profissional por coluna) e o valor quebra em duas linhas ("R$"
 * em cima, o número embaixo), então o texto corrido sai embaralhado. Aqui o
 * quadro é lido pela posição de cada pedaço na página: a coluna é a do
 * cabeçalho mais perto e a linha é a do rótulo mais perto.
 *
 * Às vezes é o único lugar com a receita das assinaturas: nas linhas de
 * atendimento, a visita do cliente do clube aparece sem valor.
 *
 * Em planilha, CSV ou HTML o quadro já vem em células (`tabelasDasCelulas`).
 *
 * Puro: roda no servidor e nos testes.
 * O BarberMeta nunca calcula comissão: só copia a que o quadro mostra.
 */
import { normalizar, type ParteLida, type TotalParte } from './arquivoPartes'
import { idDaEquipe, lerDinheiro } from './arquivoReceita'

export interface ItemPdf { str: string; x: number; y: number; width: number; fontSize: number }

export type CampoResumo = 'servicos' | 'produtos' | 'assinaturas' | 'bruto' | 'comissao' | 'atendimentos' | 'liquido'
export type ValoresResumo = Partial<Record<CampoResumo, number>>

export interface TabelaResumo {
  entidades: { nome: string; valores: ValoresResumo }[]
  /** A coluna (ou linha) "Total". */
  total: ValoresResumo | null
}

/** Páginas do começo do PDF onde o quadro costuma ficar. */
export const PAGINAS_RESUMO = 3

/** Rótulo da linha (ou coluna) → o que ela mede. */
export function campoDoRotulo(s: string): CampoResumo | null {
  const n = normalizar(s)
  if (!n) return null
  // "Comissão (%)", "% comissão": é a porcentagem, não o valor.
  if (/%/.test(s) || /percent|porcent/.test(n)) return null
  if (/liquid/.test(n)) return 'liquido'
  if (/comiss/.test(n)) return 'comissao'
  if (/taxa|desconto|gorjeta|estorno|ticket|media/.test(n)) return null
  if (/atendiment|comanda|^(qtd|quantidade|numero|n de|no de)\b|clientes atendidos/.test(n)) return 'atendimentos'
  if (/servic/.test(n)) return 'servicos'
  if (/produt/.test(n)) return 'produtos'
  if (/assinat|clube|plano|recorren|mensalidade/.test(n)) return 'assinaturas'
  if (/bruto|faturamento|rendimento|receita|^total$|valor total|total geral|vendas/.test(n)) return 'bruto'
  return null
}

const ehNomeDeTotal = (s: string) => /^(total|totais|geral|total geral|casa|todos|soma)$/.test(normalizar(s))

/** "R$", "R$ 721,50", "1.750,10", "1750.1", "1,750.10", "45". Porcentagem não. */
const NUMERO = /^(R\$\s*)?-?(\d[\d.]*(,\d{1,2})?|\d{1,3}(,\d{3})+(\.\d{1,2})?)$|^R\$$/
const ehNumero = (s: string) => NUMERO.test(s)
const ehData = (s: string) => /\d{1,2}[/.-]\d{1,2}/.test(s) || /\d{1,2}:\d{2}/.test(s)

interface Pedaco { s: string; x: number; y: number; w: number; fs: number }
interface Linha { y: number; itens: Pedaco[] }

/** Um valor em reais ("R$ 4.619,25", "10.127,35"). */
const VALOR = /(?:R\$\s*)?-?\d{1,3}(?:\.\d{3})*,\d{2}/g

/**
 * O PDF às vezes junta os valores de duas colunas vizinhas num pedaço só
 * ("R$ 4.619,25 R$ 5.584,00"). Cada valor vira um pedaço, na posição em que
 * fica dentro do texto: assim cada um cai na coluna certa.
 */
function partirValores(p: Pedaco): Pedaco[] {
  const achados: { s: string; i: number }[] = []
  const re = new RegExp(VALOR.source, 'g')
  for (let m = re.exec(p.s); m; m = re.exec(p.s)) achados.push({ s: m[0].trim(), i: m.index })
  if (achados.length < 2 || p.s.replace(re, '').trim()) return [p]
  const n = p.s.length
  return achados.map((a) => ({ ...p, s: a.s, x: p.x + (p.w * a.i) / n, w: (p.w * a.s.length) / n }))
}

function linhasDe(itens: ItemPdf[]): Linha[] {
  const ps: Pedaco[] = itens
    .filter((i) => i.str && i.str.trim())
    .map((i) => {
      const fs = i.fontSize || 8
      return { s: i.str.trim(), x: i.x, y: i.y, w: i.width || i.str.length * fs * 0.5, fs }
    })
    .flatMap(partirValores)
  ps.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x))
  const linhas: Linha[] = []
  for (const p of ps) {
    const l = linhas[linhas.length - 1]
    if (l && Math.abs(l.y - p.y) <= Math.max(2, p.fs * 0.45)) l.itens.push(p)
    else linhas.push({ y: p.y, itens: [p] })
  }
  for (const l of linhas) l.itens.sort((a, b) => a.x - b.x)
  return linhas
}

/**
 * Pedaços vizinhos do cabeçalho ("Carlos" "Demôi") viram uma coluna só,
 * lado a lado ou um em cima do outro (nome que quebra em duas linhas na
 * célula). O texto da coluna vai de cima para baixo, da esquerda para a direita.
 */
function colunasDoCabecalho(itens: Pedaco[]): { texto: string; x: number; fim: number }[] {
  const grupos: { ps: Pedaco[]; x: number; fim: number }[] = []
  for (const p of [...itens].sort((a, b) => a.x - b.x)) {
    const g = grupos[grupos.length - 1]
    if (g && p.x - g.fim < p.fs * 0.6) { g.ps.push(p); g.fim = Math.max(g.fim, p.x + p.w) }
    else grupos.push({ ps: [p], x: p.x, fim: p.x + p.w })
  }
  return grupos.map((g) => ({
    texto: [...g.ps].sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x)).map((p) => p.s).join(' '),
    x: g.x,
    fim: g.fim,
  }))
}

/**
 * Linhas coladas no cabeçalho, logo acima e logo abaixo, só com texto: é o
 * nome de uma coluna que quebrou ("Carlos" em cima, "Demôi" embaixo).
 * Sem elas, os números dessa coluna caem na coluna do lado.
 */
function linhasDoCabecalhoQuebrado(linhas: Linha[], h: number, fs: number): number[] {
  const cab = linhas[h]
  const soTexto = (l: Linha) => l.itens.every((p) => !ehNumero(p.s) && !ehData(p.s) && !/%$/.test(p.s))
  const cabe = (l: Linha) =>
    Math.abs(l.y - cab.y) <= 1.1 * fs && l.itens.length < cab.itens.length && soTexto(l) &&
    // fica dentro das colunas do cabeçalho (o título da página fica de fora)
    l.itens.every((p) => p.x >= cab.itens[0].x - fs && p.x + p.w <= cab.itens[cab.itens.length - 1].x + cab.itens[cab.itens.length - 1].w + fs)
  return [h - 1, h + 1].filter((i) => i >= 0 && i < linhas.length && cabe(linhas[i]))
}

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b)
  return o.length ? o[Math.floor(o.length / 2)] : 8
}

function tabelasDaPagina(itens: ItemPdf[]): TabelaResumo[] {
  const linhas = linhasDe(itens)
  const out: TabelaResumo[] = []
  for (let h = 0; h < linhas.length; h++) {
    const cab = linhas[h]
    if (cab.itens.length < 3 || cab.itens.some((p) => ehNumero(p.s) || ehData(p.s))) continue
    const fs = mediana(cab.itens.map((p) => p.fs))
    const quebradas = linhasDoCabecalhoQuebrado(linhas, h, fs)
    const itensCab = [...cab.itens, ...quebradas.flatMap((i) => linhas[i].itens)]

    // Corpo: as linhas logo abaixo, até um vão grande ou um novo cabeçalho.
    const corpo: Linha[] = []
    let yAnt = cab.y
    let k = quebradas.includes(h + 1) ? h + 2 : h + 1
    for (; k < linhas.length; k++) {
      const l = linhas[k]
      if (yAnt - l.y > 2.6 * fs) break
      if (l.itens.filter((p) => !ehNumero(p.s) && !/%$/.test(p.s)).length >= 3) break
      corpo.push(l)
      yAnt = l.y
    }
    const nums = corpo.flatMap((l) => l.itens.filter((p) => ehNumero(p.s)))
    if (nums.filter((p) => p.s !== 'R$').length < 2) continue
    const xValores = Math.min(...nums.map((p) => p.x))

    // Rótulos: o texto à esquerda dos números. O rótulo que quebra
    // ("Rendimento total" / "liquido") continua em minúscula, logo abaixo.
    const rotulos: { texto: string; ys: number[] }[] = []
    for (const l of corpo) {
      const txt = l.itens.filter((p) => !ehNumero(p.s) && p.x + p.w <= xValores + 1).map((p) => p.s).join(' ')
      if (!txt) continue
      const ult = rotulos[rotulos.length - 1]
      if (ult && /^[a-zà-ú]/.test(txt) && ult.ys[ult.ys.length - 1] - l.y <= 1.6 * fs) {
        ult.texto += ` ${txt}`
        ult.ys.push(l.y)
      } else rotulos.push({ texto: txt, ys: [l.y] })
    }
    if (rotulos.length === 0) continue
    const ys = rotulos.map((r) => r.ys.reduce((a, b) => a + b, 0) / r.ys.length)

    const cols = colunasDoCabecalho(itensCab).filter((c) => c.fim > xValores - 1)
    if (cols.length < 2) continue
    const centro = (a: number, b: number) => (a + b) / 2

    // Célula = os números da faixa da linha que ficam mais perto da coluna.
    const celulas: (number | null)[][] = rotulos.map(() => cols.map(() => null))
    for (let i = 0; i < rotulos.length; i++) {
      const cima = i === 0 ? centro(cab.y, ys[0]) : centro(ys[i - 1], ys[i])
      const baixo = i === rotulos.length - 1 ? ys[i] - (cima - ys[i]) : centro(ys[i], ys[i + 1])
      const porCol = new Map<number, Pedaco[]>()
      for (const p of nums) {
        if (p.y > cima || p.y <= baixo) continue
        const meio = p.x + p.w / 2
        let melhor = 0
        for (let j = 1; j < cols.length; j++) {
          if (Math.abs(centro(cols[j].x, cols[j].fim) - meio) < Math.abs(centro(cols[melhor].x, cols[melhor].fim) - meio)) melhor = j
        }
        porCol.set(melhor, [...(porCol.get(melhor) ?? []), p])
      }
      porCol.forEach((ps, j) => {
        ps.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x))
        celulas[i][j] = lerDinheiro(ps.map((p) => p.s).join(' '))
      })
    }

    const tabela = montarTabela(rotulos.map((r) => r.texto), cols.map((c) => c.texto), celulas)
    if (!tabela) continue
    out.push(tabela)
    h = k - 1
  }
  return out
}

/**
 * Rótulos das linhas, cabeçalhos das colunas e os números de cada célula →
 * quadro. Decide se está deitado (uma medida por linha) ou em pé (uma
 * medida por coluna) pelo lado que tem mais rótulos de medida.
 */
function montarTabela(rotulos: string[], cols: string[], celulas: (number | null)[][]): TabelaResumo | null {
  const camposLinha = rotulos.map((r) => campoDoRotulo(r))
  const camposCol = cols.map((c) => campoDoRotulo(c))
  const conta = (cs: (CampoResumo | null)[]) => cs.filter((c) => c && c !== 'liquido').length
  const nLinha = conta(camposLinha)
  const nCol = conta(camposCol)

  const tabela: TabelaResumo = { entidades: [], total: null }
  const guardar = (nome: string, valores: ValoresResumo) => {
    if (!nome.trim() || Object.keys(valores).length === 0) return
    if (ehNomeDeTotal(nome)) tabela.total = valores
    else tabela.entidades.push({ nome: nome.trim().slice(0, 60), valores })
  }
  if (nLinha >= 2 && nLinha >= nCol) {
    // Deitado: um profissional por coluna, uma medida por linha.
    cols.forEach((c, j) => {
      const v: ValoresResumo = {}
      camposLinha.forEach((campo, i) => { if (campo && celulas[i]?.[j] != null && v[campo] == null) v[campo] = celulas[i][j]! })
      guardar(c, v)
    })
  } else if (nCol >= 2) {
    // Em pé: um profissional por linha, uma medida por coluna.
    rotulos.forEach((r, i) => {
      const v: ValoresResumo = {}
      camposCol.forEach((campo, j) => { if (campo && celulas[i]?.[j] != null && v[campo] == null) v[campo] = celulas[i][j]! })
      guardar(r, v)
    })
  } else return null
  return tabela.entidades.length ? tabela : null
}

/**
 * Planilha, CSV ou HTML: o quadro já vem em células, então basta achar o
 * cabeçalho (só texto) e as linhas logo abaixo com rótulo + números.
 */
export function tabelasDasCelulas(linhas: string[][]): TabelaResumo[] {
  const out: TabelaResumo[] = []
  const limpa = (l: string[]) => {
    const c = (l ?? []).map((x) => String(x ?? '').replace(/\s+/g, ' ').trim())
    while (c.length && !c[c.length - 1]) c.pop()
    return c
  }
  const ate = Math.min(linhas.length, 400)
  for (let h = 0; h < ate; h++) {
    const cab = limpa(linhas[h])
    const cheias = cab.filter(Boolean)
    if (cheias.length < 3 || cheias.some((c) => ehNumero(c) || ehData(c))) continue
    const cols = cab.slice(1)
    const rotulos: string[] = []
    const celulas: (number | null)[][] = []
    let k = h + 1
    for (; k < linhas.length; k++) {
      const l = limpa(linhas[k])
      const rot = l[0] ?? ''
      if (!rot || ehNumero(rot) || ehData(rot)) break
      const resto = l.slice(1, cab.length)
      if (resto.some((c) => c && !ehNumero(c))) break
      if (!resto.some((c) => c && c !== 'R$')) break
      rotulos.push(rot)
      celulas.push(cols.map((_, j) => lerDinheiro(resto[j])))
    }
    const t = rotulos.length ? montarTabela(rotulos, cols, celulas) : null
    if (t) { out.push(t); h = k - 1 }
  }
  return out
}

/** Os quadros das primeiras páginas do PDF (ainda sem saber quem é da equipe). */
export function tabelasDeResumo(paginas: ItemPdf[][]): TabelaResumo[] {
  return paginas.slice(0, PAGINAS_RESUMO).flatMap((p) => tabelasDaPagina(p))
}

/**
 * O quadro com mais gente da equipe vira as linhas de total da leitura (com
 * fonte "resumo": valem mais que a soma das linhas). null se nenhum quadro
 * tem pelo menos dois da equipe (ou o único barbeiro).
 */
export function parteDoResumo(tabelas: TabelaResumo[], equipe: { id: string; nome: string }[], periodo = ''): ParteLida | null {
  let melhor: TabelaResumo | null = null
  let melhorN = 0
  for (const t of tabelas) {
    const n = new Set(t.entidades.map((e) => idDaEquipe(e.nome, equipe)).filter(Boolean)).size
    if (n > melhorN) { melhor = t; melhorN = n }
  }
  if (!melhor || melhorN < Math.min(2, equipe.length)) return null

  const total = (nome: string, id: string, v: ValoresResumo): TotalParte => ({
    barbeiro_id: id,
    nome,
    faturamento: v.bruto ?? null,
    comissao: v.comissao ?? null,
    atendimentos: v.atendimentos ?? null,
    fonte: 'resumo',
    servicos: v.servicos ?? null,
    produtos: v.produtos ?? null,
    assinaturas: v.assinaturas ?? null,
    bruto: v.bruto ?? null,
  })
  const usados = new Set<string>()
  const totais: TotalParte[] = []
  for (const e of melhor.entidades) {
    let id = idDaEquipe(e.nome, equipe)
    if (id && usados.has(id)) id = ''
    if (id) usados.add(id)
    totais.push(total(e.nome, id, e.valores))
  }
  const t = melhor.total
  return {
    grupos: [],
    totais,
    total_geral: t
      ? { ...total('Total', '', t) }
      : { faturamento: null, comissao: null, atendimentos: null },
    periodo,
    aviso: avisoDoQuadro(melhor),
  }
}

const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * A soma dos profissionais tem que dar o total do próprio quadro. Se não der,
 * alguma coluna se perdeu na leitura: o dono é avisado para conferir.
 */
export function avisoDoQuadro(t: TabelaResumo): string {
  if (!t.total) return ''
  for (const [campo, nome] of [['bruto', 'faturamento'], ['comissao', 'comissão']] as const) {
    const total = t.total[campo]
    if (total == null) continue
    const soma = t.entidades.reduce((a, e) => a + (e.valores[campo] ?? 0), 0)
    if (Math.abs(soma - total) > 1) {
      return `No quadro do relatório, a soma dos profissionais (${reais(soma)}) não bate com o total de ${nome} (${reais(total)}). Confira os números de cada um antes de salvar.`
    }
  }
  return ''
}

/** O quadro em texto limpo, para a leitura de uma vez (arquivo curto). */
export function textoDoResumo(parte: ParteLida): string {
  const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const linha = (nome: string, t: Partial<TotalParte>) => {
    const ps = [
      t.servicos != null ? `serviços ${brl(t.servicos)}` : '',
      t.produtos != null ? `produtos ${brl(t.produtos)}` : '',
      t.assinaturas != null ? `assinaturas ${brl(t.assinaturas)}` : '',
      t.bruto != null ? `total bruto ${brl(t.bruto)}` : '',
      t.comissao != null ? `comissão ${brl(t.comissao)}` : '',
      t.atendimentos != null ? `atendimentos ${t.atendimentos}` : '',
    ].filter(Boolean)
    return ps.length ? `- ${nome}: ${ps.join('; ')}` : ''
  }
  const linhas = parte.totais.map((t) => linha(t.nome, t)).filter(Boolean)
  const tg = linha('Total da casa', parte.total_geral)
  return [
    'Quadro de resumo por profissional, lido pela posição na página (estes valores estão certos):',
    ...linhas,
    tg,
  ].filter(Boolean).join('\n')
}
