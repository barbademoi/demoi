/**
 * BARBERMETA 2.0 · lê o arquivo que o dono exportou do sistema de gestão
 * (Agenda Serviço, AppBarber, Cash Barber…) para a IA copiar os números.
 *
 * Só roda no servidor:
 *   - PDF            → tira o texto de cada página aqui (linhas e colunas) e
 *                      manda como texto. PDF escaneado (só imagem) e curto vai
 *                      inteiro para a IA ler.
 *   - Excel (.xlsx)  → abre o zip e as abas aqui e manda como tabela de texto.
 *   - "Excel" em HTML (muitos sistemas exportam assim com .xls) → tabela.
 *   - CSV / TXT      → tabela (aceita ; , ou tab, UTF-8 ou Windows-1252).
 *   - .xls antigo (binário) não dá para abrir aqui: pede PDF, CSV ou print.
 *
 * Texto é bem mais barato para a IA do que imagem. Relatório curto (o resumo
 * por profissional) vai numa leitura só. Relatório longo (uma linha por
 * atendimento, 30+ páginas) volta como `longo`: a tela manda em partes, a IA
 * só copia os valores de cada parte e quem soma é o código (lib/bm2/arquivoPartes).
 */
import { inflateRawSync } from 'zlib'
import { tabelasDeResumo, tabelasDasCelulas, type ItemPdf, type TabelaResumo } from './arquivoResumo'
import { remontarTabelasPdf } from './arquivoPdfTabela'

export type ArquivoLido =
  /** PDF escaneado e curto: a IA lê o PDF inteiro. */
  | { tipo: 'pdf'; base64: string }
  /**
   * Cabe numa leitura só. `resumos`: quadros de resumo do começo do PDF,
   * lidos pela posição na página (lib/bm2/arquivoResumo).
   */
  | { tipo: 'tabela'; texto: string; linhas: number; paginas: number | null; pdf: boolean; resumos?: TabelaResumo[] }
  /**
   * Longo: lido pela receita (lib/bm2/arquivoReceita) ou em partes
   * (lib/bm2/arquivoPartes). `pdf`: as colunas vieram do espaço entre os
   * textos (célula vazia some); em planilha a célula vazia fica no lugar.
   */
  | { tipo: 'longo'; linhas: string[]; paginas: number | null; pdf: boolean; resumos?: TabelaResumo[] }
  | { tipo: 'erro'; mensagem: string }

/** Até aqui vai numa leitura só (o resumo por profissional fica bem abaixo). */
export const LINHAS_LEITURA_UNICA = 250
const CHARS_LEITURA_UNICA = 30_000
/** Teto do relatório longo: uns 150 páginas de atendimentos. */
export const MAX_LINHAS_ARQUIVO = 8_000
const MAX_CHARS = 700_000
const MAX_PAGINAS_PDF = 200
/** PDF sem texto (escaneado) só vai inteiro para a IA até aqui. */
const MAX_PAGINAS_PDF_IMAGEM = 15
/** Proteção contra zip que "explode" ao abrir. */
const MAX_DESCOMPACTADO = 40_000_000

const PEDIR_OUTRO = 'Exporte em Excel (.xlsx) ou CSV, ou mande o print do resumo por profissional.'

export async function lerArquivoDoSistema(buf: Buffer): Promise<ArquivoLido> {
  if (buf.length < 4) return { tipo: 'erro', mensagem: 'O arquivo está vazio.' }

  if (buf.subarray(0, 4).toString('latin1') === '%PDF') return lerPdf(buf)

  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    try {
      return tabelaParaTexto(lerXlsx(buf), null)
    } catch {
      return { tipo: 'erro', mensagem: 'Não deu para abrir esta planilha. Exporte em PDF ou CSV, ou mande o print.' }
    }
  }

  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    return {
      tipo: 'erro',
      mensagem: 'Este Excel é do formato antigo (.xls). Exporte em PDF ou CSV, ou abra no Excel e salve como .xlsx. O print também funciona.',
    }
  }

  const texto = decodificar(buf)
  if (/<table[\s>]/i.test(texto)) return tabelaParaTexto(lerTabelaHtml(texto), null)
  if (/[\u0000-\u0008\u000e-\u001f]/.test(texto.slice(0, 2000))) {
    return { tipo: 'erro', mensagem: 'Este tipo de arquivo não dá para ler. Mande em Excel (.xlsx), CSV ou PDF, ou o print.' }
  }
  return tabelaParaTexto(lerCsv(texto), null)
}

/**
 * Planilha crua (abas e células), para a lista de clientes com telefone:
 * Excel, CSV, tabela HTML ou PDF com texto. Não vai para a IA.
 */
export async function lerPlanilhaCrua(buf: Buffer): Promise<{ abas: { nome: string; linhas: string[][] }[] } | { erro: string }> {
  if (buf.length < 4) return { erro: 'O arquivo está vazio.' }
  if (buf.subarray(0, 4).toString('latin1') === '%PDF') {
    try {
      const { extractTextItems } = await import('unpdf')
      const r = await extractTextItems(new Uint8Array(buf))
      const paginas = r.items as unknown as ItemPdf[][]
      if (paginas.length > MAX_PAGINAS_PDF) return { erro: `Esse PDF tem ${paginas.length} páginas. Exporte em Excel ou CSV.` }
      const linhas: string[][] = []
      for (const itens of paginas) for (const l of linhasDaPagina(itens)) linhas.push(l.split(' | '))
      if (linhas.length === 0) return { erro: 'Esse PDF não tem texto para ler. Exporte em Excel ou CSV.' }
      return { abas: [{ nome: 'PDF', linhas }] }
    } catch {
      return { erro: 'Não deu para abrir este PDF. Exporte em Excel ou CSV.' }
    }
  }
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    try {
      return { abas: lerXlsx(buf) }
    } catch {
      return { erro: 'Não deu para abrir esta planilha. Exporte em CSV ou salve de novo como .xlsx.' }
    }
  }
  if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    return { erro: 'Este Excel é do formato antigo (.xls). Exporte em CSV ou salve como .xlsx.' }
  }
  const texto = decodificar(buf)
  if (/<table[\s>]/i.test(texto)) return { abas: lerTabelaHtml(texto) }
  if (/[\u0000-\u0008\u000e-\u001f]/.test(texto.slice(0, 2000))) return { erro: 'Este tipo de arquivo não dá para ler. Mande em Excel (.xlsx) ou CSV.' }
  return { abas: lerCsv(texto) }
}

// ─── PDF: texto de cada página, em linhas e colunas ─────────────────────────

async function lerPdf(buf: Buffer): Promise<ArquivoLido> {
  let paginas: ItemPdf[][]
  try {
    const { extractTextItems } = await import('unpdf')
    const r = await extractTextItems(new Uint8Array(buf))
    paginas = r.items as unknown as ItemPdf[][]
  } catch {
    return { tipo: 'erro', mensagem: `Não deu para abrir este PDF. ${PEDIR_OUTRO}` }
  }
  const total = paginas.length
  if (total > MAX_PAGINAS_PDF) {
    return { tipo: 'erro', mensagem: `Esse PDF tem ${total} páginas, passa do que dá para ler (${MAX_PAGINAS_PDF}). Exporte um período menor.` }
  }

  let linhas: string[] = []
  let letras = 0
  for (const itens of paginas) {
    for (const l of linhasDaPagina(itens)) {
      linhas.push(l)
      letras += l.length
    }
  }
  // Tabela com a célula quebrada em várias linhas (cliente, serviço): remonta
  // cada atendimento pela posição. Sem quebra, fica a leitura de sempre.
  try {
    const rem = remontarTabelasPdf(paginas)
    if (rem.atendimentos >= 10 && rem.juntados + rem.divididos > 0) linhas = rem.linhas
  } catch {
    // Se a remontagem falhar, segue a leitura linha por linha.
  }

  // Quase sem texto: é imagem escaneada.
  if (letras < 40 * Math.max(1, total)) {
    if (total <= MAX_PAGINAS_PDF_IMAGEM) return { tipo: 'pdf', base64: buf.toString('base64') }
    return { tipo: 'erro', mensagem: `Esse PDF é uma imagem escaneada de ${total} páginas, sem texto para ler. ${PEDIR_OUTRO}` }
  }
  const lido = tabelaParaTexto([{ nome: 'PDF', linhas: linhas.map((l) => l.split(' | ')) }], total)
  if (lido.tipo !== 'tabela' && lido.tipo !== 'longo') return lido
  let resumos: TabelaResumo[] = []
  try {
    resumos = tabelasDeResumo(paginas)
  } catch {
    // O quadro é um extra: sem ele, a leitura segue pelas linhas.
  }
  return resumos.length ? { ...lido, resumos } : lido
}

/**
 * Junta os pedaços de texto da página em linhas (mesma altura) e separa as
 * colunas por " | " quando o espaço entre dois pedaços é grande.
 */
export function linhasDaPagina(itens: ItemPdf[]): string[] {
  const validos = itens.filter((i) => i.str && i.str.trim())
  // De cima para baixo (y maior primeiro), depois da esquerda para a direita.
  validos.sort((a, b) => (Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x))
  const grupos: ItemPdf[][] = []
  for (const it of validos) {
    const g = grupos[grupos.length - 1]
    const tol = Math.max(2, (it.fontSize || 8) * 0.45)
    if (g && Math.abs(g[0].y - it.y) <= tol) g.push(it)
    else grupos.push([it])
  }
  return grupos.map((g) => {
    g.sort((a, b) => a.x - b.x)
    let s = ''
    let fim = -Infinity
    for (const it of g) {
      const fs = it.fontSize || 8
      const vao = it.x - fim
      if (s) s += vao > fs * 1.1 ? ' | ' : vao > fs * 0.12 ? ' ' : ''
      s += it.str.trim()
      fim = it.x + (it.width || it.str.length * fs * 0.5)
    }
    return s.replace(/\s+/g, ' ').trim()
  }).filter(Boolean)
}

// ─── Saída ───────────────────────────────────────────────────────────────────

type Abas = { nome: string; linhas: string[][] }[]

function tabelaParaTexto(abas: Abas, paginas: number | null): ArquivoLido {
  const saida: string[] = []
  let total = 0
  const varias = abas.filter((a) => a.linhas.length > 0).length > 1
  for (const aba of abas) {
    const linhas = aba.linhas
      .map((l) => {
        const c = l.map((x) => x.replace(/\s+/g, ' ').trim())
        while (c.length && !c[c.length - 1]) c.pop()
        return c
      })
      .filter((l) => l.some(Boolean))
    if (linhas.length === 0) continue
    total += linhas.length
    if (varias) saida.push(`# Aba: ${aba.nome}`)
    saida.push(...linhas.map((l) => l.join(' | ')))
  }
  if (total === 0) return { tipo: 'erro', mensagem: 'Não achei nenhuma linha com dados neste arquivo.' }
  if (total > MAX_LINHAS_ARQUIVO) {
    return { tipo: 'erro', mensagem: `Esse arquivo tem ${total} linhas, passa do que dá para ler (${MAX_LINHAS_ARQUIVO}). Exporte um período menor.` }
  }
  const tamanho = saida.reduce((n, l) => n + l.length + 1, 0)
  if (tamanho > MAX_CHARS) return { tipo: 'erro', mensagem: 'Esse arquivo é grande demais para ler. Exporte um período menor.' }
  const pdf = abas.length === 1 && abas[0].nome === 'PDF'
  // Quadro de resumo em células (no PDF ele é lido pela posição, em lerPdf).
  let resumos: TabelaResumo[] = []
  if (!pdf) {
    try {
      resumos = abas.flatMap((a) => tabelasDasCelulas(a.linhas))
    } catch {
      // O quadro é um extra: sem ele, a leitura segue pelas linhas.
    }
  }
  const comResumo = resumos.length ? { resumos } : {}
  if (total <= LINHAS_LEITURA_UNICA && tamanho <= CHARS_LEITURA_UNICA) {
    return { tipo: 'tabela', texto: saida.join('\n'), linhas: total, paginas, pdf, ...comResumo }
  }
  return { tipo: 'longo', linhas: saida, paginas, pdf, ...comResumo }
}

// ─── Texto: UTF-8 ou Windows-1252 ───────────────────────────────────────────

function decodificar(buf: Buffer): string {
  let t: string
  try {
    t = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    t = new TextDecoder('windows-1252').decode(buf)
  }
  return t.replace(/^﻿/, '')
}

function entidades(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

// ─── CSV ─────────────────────────────────────────────────────────────────────

function lerCsv(texto: string): Abas {
  const amostra = texto.split(/\r?\n/).slice(0, 10).join('\n')
  const conta = (c: string) => amostra.split(c).length - 1
  const sep = [';', '\t', ','].sort((a, b) => conta(b) - conta(a))[0]
  const linhas: string[][] = []
  let linha: string[] = []
  let campo = ''
  let aspas = false
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]
    if (aspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') { campo += '"'; i++ } else aspas = false
      } else campo += ch
    } else if (ch === '"' && campo === '') aspas = true
    else if (ch === sep) { linha.push(campo); campo = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++
      linha.push(campo); linhas.push(linha); linha = []; campo = ''
      if (linhas.length > MAX_LINHAS_ARQUIVO + 1) break
    } else campo += ch
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha) }
  return [{ nome: 'CSV', linhas }]
}

// ─── HTML (o "Excel" que muitos sistemas exportam) ──────────────────────────

function lerTabelaHtml(html: string): Abas {
  const limpo = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  const linhas: string[][] = []
  for (const tr of limpo.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const celulas = tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []
    linhas.push(celulas.map((c) => entidades(c.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))))
    if (linhas.length > MAX_LINHAS_ARQUIVO + 1) break
  }
  return [{ nome: 'Tabela', linhas }]
}

// ─── XLSX (zip com XML) ──────────────────────────────────────────────────────

function arquivosDoZip(buf: Buffer): Map<string, () => Buffer> {
  // Fim do diretório central: assinatura 0x06054b50, nos últimos ~64 KB.
  let fim = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66_000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break }
  }
  if (fim < 0) throw new Error('zip sem diretório')
  const qtd = buf.readUInt16LE(fim + 10)
  let p = buf.readUInt32LE(fim + 16)
  const mapa = new Map<string, () => Buffer>()
  for (let n = 0; n < qtd; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip inválido')
    const metodo = buf.readUInt16LE(p + 10)
    const compactado = buf.readUInt32LE(p + 20)
    const tamNome = buf.readUInt16LE(p + 28)
    const tamExtra = buf.readUInt16LE(p + 30)
    const tamComent = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const nome = buf.subarray(p + 46, p + 46 + tamNome).toString('utf8')
    mapa.set(nome, () => {
      const inicio = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const dados = buf.subarray(inicio, inicio + compactado)
      if (metodo === 0) return Buffer.from(dados)
      if (metodo === 8) return inflateRawSync(dados, { maxOutputLength: MAX_DESCOMPACTADO })
      throw new Error('compressão não suportada')
    })
    p += 46 + tamNome + tamExtra + tamComent
  }
  return mapa
}

function textosDentro(xml: string): string {
  return entidades((xml.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''))
}

function colunaDe(ref: string): number {
  const letras = (ref.match(/^[A-Z]+/) ?? [''])[0]
  let n = 0
  for (const l of letras) n = n * 26 + (l.charCodeAt(0) - 64)
  return Math.max(0, n - 1)
}

/** Índices dos estilos de célula (cellXfs) que mostram data ou hora. */
function estilosDeData(xml: string): Set<number> {
  const proprios = new Map<number, string>()
  for (const m of xml.match(/<numFmt\b[^>]*>/g) ?? []) {
    const id = Number(/numFmtId="(\d+)"/.exec(m)?.[1] ?? NaN)
    if (Number.isFinite(id)) proprios.set(id, entidades(/formatCode="([^"]*)"/.exec(m)?.[1] ?? ''))
  }
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? ''
  const datas = new Set<number>()
  ;(xfs.match(/<xf\b[^>]*>/g) ?? []).forEach((xf, i) => {
    const id = Number(/numFmtId="(\d+)"/.exec(xf)?.[1] ?? 0)
    // Formatos prontos de data/hora do Excel: 14–22 e 45–47.
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) { datas.add(i); return }
    const codigo = (proprios.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')
    if (/[dy]/i.test(codigo) || /h+:m/i.test(codigo)) datas.add(i)
  })
  return datas
}

/** Número de data do Excel → "DD/MM/AAAA", "DD/MM/AAAA HH:MM" ou "HH:MM". */
function dataDoExcel(n: number): string {
  const d = new Date(Math.round((n - 25569) * 86400) * 1000)
  const dois = (x: number) => String(x).padStart(2, '0')
  const hora = `${dois(d.getUTCHours())}:${dois(d.getUTCMinutes())}`
  if (n < 1) return hora
  const data = `${dois(d.getUTCDate())}/${dois(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`
  return n % 1 ? `${data} ${hora}` : data
}

function lerXlsx(buf: Buffer): Abas {
  const zip = arquivosDoZip(buf)
  const ler = (nome: string) => zip.get(nome)?.().toString('utf8') ?? ''

  const compartilhados = (ler('xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>/g) ?? []).map(textosDentro)
  const estilosData = estilosDeData(ler('xl/styles.xml'))

  // Ordem das abas pelo workbook; cai para sheet1, sheet2… se faltar algo.
  const rels = new Map<string, string>()
  for (const m of ler('xl/_rels/workbook.xml.rels').match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = /\bId="([^"]+)"/.exec(m)?.[1]
    const alvo = /\bTarget="([^"]+)"/.exec(m)?.[1]
    if (id && alvo) rels.set(id, alvo.replace(/^\/?(xl\/)?/, 'xl/'))
  }
  const abas: { nome: string; caminho: string }[] = []
  for (const m of ler('xl/workbook.xml').match(/<sheet\b[^>]*>/g) ?? []) {
    const nome = entidades(/\bname="([^"]*)"/.exec(m)?.[1] ?? 'Aba')
    const rid = /\br:id="([^"]+)"/.exec(m)?.[1] ?? ''
    const caminho = rels.get(rid)
    if (caminho && zip.has(caminho)) abas.push({ nome, caminho })
  }
  if (abas.length === 0) {
    Array.from(zip.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10))
      .forEach((caminho, i) => abas.push({ nome: `Aba ${i + 1}`, caminho }))
  }

  return abas.slice(0, 5).map(({ nome, caminho }) => {
    const xml = ler(caminho)
    const linhas: string[][] = []
    for (const row of xml.match(/<row\b[\s\S]*?<\/row>/g) ?? []) {
      const linha: string[] = []
      for (const c of row.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
        const abre = (c.match(/^<c\b[^>]*/) ?? [''])[0]
        const ref = /\br="([A-Z]+\d+)"/.exec(abre)?.[1] ?? ''
        const t = /\bt="([^"]+)"/.exec(abre)?.[1] ?? 'n'
        const estilo = Number(/\bs="(\d+)"/.exec(abre)?.[1] ?? -1)
        const v = /<v>([\s\S]*?)<\/v>/.exec(c)?.[1] ?? ''
        let valor = ''
        if (t === 's') valor = compartilhados[parseInt(v, 10)] ?? ''
        else if (t === 'inlineStr') valor = textosDentro(c)
        else if (t === 'n' && v !== '' && Number.isFinite(Number(v))) {
          const n = Number(v)
          // Data no Excel é um número (dias desde 1900) com formato de data.
          if (estilosData.has(estilo) && n >= 0 && n < 2_958_466) valor = dataDoExcel(n)
          // 1750.0999999999999 → 1750.1
          else valor = /\.\d{3,}/.test(v) ? String(Math.round(n * 100) / 100) : v
        } else valor = entidades(v)
        const col = ref ? colunaDe(ref) : linha.length
        while (linha.length < col) linha.push('')
        linha[col] = valor
      }
      linhas.push(linha)
      if (linhas.length > MAX_LINHAS_ARQUIVO + 1) break
    }
    return { nome, linhas }
  })
}
