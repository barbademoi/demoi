import type { ItemPdf } from './arquivoResumo'

/**
 * BarberMeta 2.0 · PDF com a célula quebrada em várias linhas.
 *
 * Em muitos relatórios (ex.: Agenda Serviço, "Faturamento total") o nome do
 * cliente e o do serviço não cabem na coluna e quebram em 2 ou 3 linhas,
 * centralizadas em volta da linha da data:
 *
 *              CORTE DE        Fulano
 *   01/10  09:00  45,00   CABELO   de Tal     Pix
 *
 * Lido linha por linha, cada pedaço vira uma linha solta e o atendimento
 * perde o cliente. Aqui o atendimento é remontado pela posição: as colunas
 * vêm do cabeçalho da tabela ("Data | Hora | Valor | Serviço | Cliente"), e
 * cada pedaço de texto vai para o atendimento mais perto dele (a linha com a
 * data). Não depende do sistema: vale para qualquer tabela com cabeçalho e
 * data na primeira coluna.
 */

interface Coluna { nome: string; x0: number; x1: number; texto: boolean }
interface Linha { y: number; fs: number; itens: ItemPdf[] }

const NOME_COLUNA =
  /^(data|dia|hora|hor[aá]rio|valor|valor total|pre[cç]o|total|servi[cç]os?|produtos?|itens?|descri[cç][aã]o|clientes?|forma|forma de pagamento|pagamento|profissional|barbeiro|colaborador|comiss[aã]o|qtd\.?|quantidade|desconto|status|tipo)$/i
/** Colunas de texto, as que quebram em várias linhas. */
const COLUNA_TEXTO =
  /^(servi[cç]os?|produtos?|itens?|descri[cç][aã]o|clientes?|forma|forma de pagamento|pagamento|profissional|barbeiro|colaborador|status|tipo)$/i
const DATA = /^\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?$/
/** Título, seção ou total no meio da tabela: nunca é pedaço de atendimento. */
const TITULO = /^(sub)?total\b|^(servi[cç]os|produtos|assinaturas|pacotes|planos|vendas|comiss[oõ]es)\s*:?$/i

const largura = (it: ItemPdf) => it.width || it.str.length * (it.fontSize || 8) * 0.5

function emLinhas(itens: ItemPdf[]): Linha[] {
  const validos = itens.filter((i) => i.str && i.str.trim())
  validos.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x))
  const linhas: Linha[] = []
  for (const it of validos) {
    const l = linhas[linhas.length - 1]
    const tol = Math.max(2, (it.fontSize || 8) * 0.45)
    if (l && Math.abs(l.y - it.y) <= tol) l.itens.push(it)
    else linhas.push({ y: it.y, fs: it.fontSize || 8, itens: [it] })
  }
  for (const l of linhas) l.itens.sort((a, b) => a.x - b.x)
  return linhas
}

/** A linha é o cabeçalho de uma tabela com data? Devolve as colunas. */
function cabecalhoDe(l: Linha): Coluna[] | null {
  const cols = l.itens.map((it) => ({ nome: it.str.trim(), x0: it.x, x1: it.x + largura(it), texto: false }))
  const conhecidas = cols.filter((c) => NOME_COLUNA.test(c.nome))
  if (conhecidas.length < 3 || conhecidas.length < cols.length - 1) return null
  if (!cols.some((c) => /^(data|dia)$/i.test(c.nome))) return null
  for (const c of cols) c.texto = COLUNA_TEXTO.test(c.nome)
  return cols
}

/**
 * O eixo do meio da página: o centro dos títulos de seção sozinhos na linha
 * ("Serviços", "Produtos"), que o sistema centraliza; sem eles, o meio entre
 * o texto mais à esquerda e o mais à direita do PDF inteiro.
 */
function eixoDaPagina(paginas: ItemPdf[][]): { meio: number; folga: number } | null {
  const todos = paginas.flat().filter((it) => it.str && it.str.trim())
  if (!todos.length) return null
  const x0 = Math.min(...todos.map((it) => it.x))
  const x1 = Math.max(...todos.map((it) => it.x + largura(it)))
  const folga = Math.max(4, (x1 - x0) * 0.012)
  const centros: number[] = []
  for (const itens of paginas) {
    for (const l of emLinhas(itens)) {
      if (l.itens.length === 1 && TITULO.test(l.itens[0].str.trim())) centros.push(l.itens[0].x + largura(l.itens[0]) / 2)
    }
  }
  if (centros.length >= 2) {
    centros.sort((a, b) => a - b)
    const mediana = centros[Math.floor(centros.length / 2)]
    // só vale se os títulos estão mesmo centralizados (e não na margem)
    if (centros.filter((c) => Math.abs(c - mediana) <= folga).length >= centros.length * 0.6 && Math.abs(mediana - (x0 + x1) / 2) <= (x1 - x0) * 0.1) {
      return { meio: mediana, folga }
    }
  }
  return { meio: (x0 + x1) / 2, folga }
}

/**
 * Linhas que são título da página: um texto curto, sem número, centralizado
 * na página, no topo dela, no pé dela ou logo antes de um título de seção
 * ("Serviços", "Produtos") ou do cabeçalho de uma tabela. No pé da página fica
 * o nome do profissional cujo bloco começa na página seguinte (a Agenda
 * Serviço às vezes quebra a página logo depois do nome).
 */
function tituloCentralizado(linhas: Linha[], cab: boolean[], eixo: { meio: number; folga: number } | null): boolean[] {
  if (!eixo) return linhas.map(() => false)
  return linhas.map((l, i) => {
    if (l.itens.length !== 1) return false
    const it = l.itens[0]
    const t = it.str.trim()
    if (!t || t.length > 40 || /\d/.test(t) || TITULO.test(t)) return false
    if (Math.abs(it.x + largura(it) / 2 - eixo.meio) > eixo.folga) return false
    const prox = linhas[i + 1]
    return i <= 1 || !prox || cab[i + 1] || TITULO.test(textoDaLinha(prox))
  })
}

/** Coluna do pedaço: a que mais se sobrepõe a ele; sem sobreposição, a mais perto. */
function colunaDe(cols: Coluna[], x0: number, x1: number): number {
  let melhor = -1
  let sobra = 0
  for (let i = 0; i < cols.length; i++) {
    const s = Math.min(x1, cols[i].x1) - Math.max(x0, cols[i].x0)
    if (s > sobra) { sobra = s; melhor = i }
  }
  if (melhor >= 0) return melhor
  let dist = Infinity
  for (let i = 0; i < cols.length; i++) {
    const d = x1 < cols[i].x0 ? cols[i].x0 - x1 : x0 - cols[i].x1
    if (d < dist) { dist = d; melhor = i }
  }
  return melhor
}

/**
 * Um pedaço que atravessa duas colunas ("assinatura CABELO CLUBE") é
 * dividido nas palavras, pela posição de cada letra.
 */
function pedacos(cols: Coluna[], it: ItemPdf): { col: number; str: string; dividido: boolean }[] {
  const s = it.str.replace(/\s+/g, ' ').trim()
  const x1 = it.x + largura(it)
  const inteiro = colunaDe(cols, it.x, x1)
  const atravessa = cols.some((c, i) => i !== inteiro && Math.min(x1, c.x1) - Math.max(it.x, c.x0) > 0)
  if (!atravessa || !s.includes(' ')) return [{ col: inteiro, str: s, dividido: false }]
  const porLetra = largura(it) / Math.max(1, it.str.length)
  const saida: { col: number; str: string; dividido: boolean }[] = []
  let pos = 0
  for (const palavra of it.str.split(/(\s+)/)) {
    if (palavra.trim()) {
      const a = it.x + pos * porLetra
      const col = colunaDe(cols, a, a + palavra.length * porLetra)
      const ultimo = saida[saida.length - 1]
      if (ultimo && ultimo.col === col) ultimo.str += ` ${palavra}`
      else saida.push({ col, str: palavra, dividido: true })
    }
    pos += palavra.length
  }
  return saida
}

function textoDaLinha(l: Linha): string {
  let s = ''
  let fim = -Infinity
  for (const it of l.itens) {
    const fs = it.fontSize || 8
    const vao = it.x - fim
    if (s) s += vao > fs * 1.1 ? ' | ' : vao > fs * 0.12 ? ' ' : ''
    s += it.str.trim()
    fim = it.x + largura(it)
  }
  return s.replace(/\s+/g, ' ').trim()
}

export interface TabelaRemontada {
  linhas: string[]
  /** Pedaços de texto que estavam em outra linha e voltaram para o atendimento. */
  juntados: number
  /** Pedaços que atravessavam duas colunas e foram divididos. */
  divididos: number
  atendimentos: number
}

/**
 * Remonta os atendimentos do PDF inteiro. Fora das tabelas (capa, quadro de
 * resumo, títulos), a linha sai igual à leitura comum.
 */
export function remontarTabelasPdf(paginas: ItemPdf[][]): TabelaRemontada {
  const saida: string[] = []
  let cols: Coluna[] | null = null
  let juntados = 0
  let divididos = 0
  let atendimentos = 0
  const eixo = eixoDaPagina(paginas)

  for (const itens of paginas) {
    const linhas = emLinhas(itens)
    // 1. Cabeçalhos e linhas com data (a âncora de cada atendimento).
    const colsDa: (Coluna[] | null)[] = []
    const ancora: boolean[] = []
    const cab: boolean[] = []
    for (const l of linhas) {
      const c = cabecalhoDe(l)
      if (c) cols = c
      cab.push(!!c)
      colsDa.push(cols)
      const iData = cols ? cols.findIndex((x) => /^(data|dia)$/i.test(x.nome)) : -1
      ancora.push(!c && !!cols && iData >= 0 && l.itens.some((it) => {
        const primeira = it.str.trim().split(/\s+/)[0]
        return DATA.test(primeira) && colunaDe(cols as Coluna[], it.x, it.x + largura(it)) === iData
      }))
    }

    // Título centralizado na página (o nome do profissional no começo do
    // bloco ou no topo de cada página): nunca é pedaço de célula. Sem isso,
    // o nome logo abaixo da última linha de uma tabela era colado no cliente
    // dela e o bloco seguinte ficava com o profissional anterior.
    const titulo = tituloCentralizado(linhas, cab, eixo)

    // 2. Cada linha só de texto, nas colunas que quebram, vai para a âncora
    //    mais perto (na mesma tabela). Um nome em 4 ou 5 linhas fica até umas
    //    3 alturas de letra longe da linha da data.
    const juntar = new Map<number, number[]>()
    const usada = new Set<number>()
    const soTexto = linhas.map((l, i) => {
      const c = colsDa[i]
      return !!c && !cab[i] && !ancora[i] && !titulo[i] && !TITULO.test(textoDaLinha(l)) && l.itens.every((it) =>
        !/\d,\d{2}\b/.test(it.str) && !!c[colunaDe(c, it.x, it.x + largura(it))]?.texto)
    })
    for (let i = 0; i < linhas.length; i++) {
      if (!soTexto[i]) continue
      const c = colsDa[i]
      const l = linhas[i]
      let perto = -1
      let dist = Infinity
      for (let j = 0; j < linhas.length; j++) {
        if (!ancora[j] || colsDa[j] !== c) continue
        const d = Math.abs(linhas[j].y - l.y)
        if (d < dist) { dist = d; perto = j }
      }
      if (perto < 0 || dist > l.fs * 3.5) continue
      // Entre a linha e a âncora só pode haver outros pedaços quebrados
      // (nada de título, total ou outra tabela no meio).
      const [a, b] = perto < i ? [perto, i] : [i, perto]
      let livre = true
      for (let k = a + 1; k < b; k++) if (!soTexto[k]) livre = false
      if (!livre) continue
      juntar.set(perto, [...(juntar.get(perto) ?? []), i])
      usada.add(i)
    }

    // 3. Monta a saída na ordem da página.
    for (let i = 0; i < linhas.length; i++) {
      if (usada.has(i)) continue
      const c = colsDa[i]
      if (!ancora[i] || !c) { const t = textoDaLinha(linhas[i]); if (t) saida.push(t); continue }
      atendimentos++
      const celulas: { y: number; x: number; str: string }[][] = c.map(() => [])
      const extra = juntar.get(i) ?? []
      for (const k of [i, ...extra]) {
        for (const it of linhas[k].itens) {
          for (const p of pedacos(c, it)) {
            if (p.col < 0) continue
            celulas[p.col].push({ y: it.y, x: it.x, str: p.str })
            if (p.dividido) divididos++
          }
        }
      }
      juntados += extra.length
      saida.push(celulas.map((cel) =>
        cel.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x)).map((p) => p.str).join(' ').trim() || '-',
      ).join(' | '))
    }
  }
  return { linhas: saida, juntados, divididos, atendimentos }
}
