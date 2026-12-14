/**
 * Telefones dos clientes: lê a lista exportada do sistema de gestão
 * (Agenda Serviço, AppBarber, Cash Barber...) em Excel, CSV ou PDF e liga
 * cada telefone ao cliente do histórico pela chave do nome.
 *
 * Tudo aqui é conta feita no código, sem IA.
 */
import { chaveCliente, nomeValido, nomeProprio } from './clientes'

export interface ContatoLido {
  nome: string
  chave: string
  telefone: string
  nascimento: string | null
  ultimo: string | null
}

export interface LeituraContatos {
  contatos: ContatoLido[]
  /** Linhas com nome que vieram no arquivo. */
  linhas: number
  /** Linhas sem telefone que dê para usar. */
  semTelefone: number
  /** Telefone repetido em mais de uma linha (ficou o mais recente). */
  repetidos: number
  colunas: { nome: string; telefone: string }
}

// DDDs do Brasil.
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
])

/**
 * "(35)99152-5632" → "5535991525632". Celular antigo com 8 dígitos ganha o 9.
 * Sem DDD, usa o `dddPadrao` (o mais comum da lista). Inválido → null.
 */
export function normalizarTelefone(bruto: string, dddPadrao?: string): string | null {
  let d = (bruto ?? '').replace(/\D/g, '').replace(/^0+/, '')
  if (!d) return null
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  if ((d.length === 8 || d.length === 9) && dddPadrao) d = dddPadrao + d
  if (d.length !== 10 && d.length !== 11) return null
  const ddd = Number(d.slice(0, 2))
  if (!DDDS.has(ddd)) return null
  let num = d.slice(2)
  if (num.length === 9) {
    if (num[0] !== '9') return null
  } else if (/^[6-9]/.test(num)) {
    num = `9${num}` // celular de antes do nono dígito
  } else if (!/^[2-5]/.test(num)) {
    return null
  }
  if (/^(\d)\1+$/.test(num)) return null // 99999-9999, 00000000
  return `55${d.slice(0, 2)}${num}`
}

/** "5535991525632" → "(35) 99152-5632". */
export function telefoneBonito(tel: string): string {
  const d = tel.replace(/^55/, '')
  const ddd = d.slice(0, 2)
  const n = d.slice(2)
  return n.length === 9 ? `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}` : `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const ehColNome = (h: string) => /^(nome|cliente|nome do cliente|nome cliente|cliente nome|nome completo|razao social)$/.test(h) || (/\b(nome|cliente)\b/.test(h) && !/servi|profission|barbeir|usuario|atendente|colaborador|empresa|plano/.test(h))
const ehColTelefone = (h: string) => /telefone|celular|whats|^fone|\bfone\b|^tel\b|^tel\.|contato/.test(h) && !/email|e-mail/.test(h)
const ehColNascimento = (h: string) => /nasc|anivers/.test(h)
const ehColUltimo = (h: string) => /ultim/.test(h)

/** "14/11/2026", "2026-11-14", "14/11" → AAAA-MM-DD (sem ano: 1904, só para o aniversário). */
function dataIso(s: string): string | null {
  const t = (s ?? '').trim()
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/.exec(t)
  if (!m) return null
  const dia = Number(m[1])
  const mes = Number(m[2])
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null
  const ano = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : 1904
  if (ano < 1900 || ano > 2100) return null
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

interface Mapa { nome: number; tels: number[]; nasc: number; ult: number; inicio: number }

/** Acha o cabeçalho (nas 20 primeiras linhas) ou, sem ele, as colunas pelo conteúdo. */
function mapear(linhas: string[][]): Mapa | null {
  for (let i = 0; i < Math.min(20, linhas.length); i++) {
    const h = linhas[i].map((c) => norm(c ?? ''))
    const nome = h.findIndex(ehColNome)
    const tels = h.map((c, j) => (ehColTelefone(c) ? j : -1)).filter((j) => j >= 0)
    if (nome >= 0 && tels.length) {
      return { nome, tels, nasc: h.findIndex(ehColNascimento), ult: h.findIndex(ehColUltimo), inicio: i + 1 }
    }
  }
  // Sem cabeçalho: a coluna com mais telefones válidos e, ao lado, a com mais letras.
  const amostra = linhas.slice(0, 200)
  const largura = Math.max(0, ...amostra.map((l) => l.length))
  let tel = -1
  let melhor = 0
  for (let j = 0; j < largura; j++) {
    const n = amostra.filter((l) => normalizarTelefone(l[j] ?? '') != null).length
    if (n > melhor) { melhor = n; tel = j }
  }
  if (tel < 0 || melhor < Math.max(3, amostra.length * 0.5)) return null
  let nome = -1
  let letras = 0
  for (let j = 0; j < largura; j++) {
    if (j === tel) continue
    const n = amostra.filter((l) => /[a-zA-ZÀ-ú]{2,}/.test(l[j] ?? '') && nomeValido(l[j] ?? '')).length
    if (n > letras) { letras = n; nome = j }
  }
  if (nome < 0) return null
  return { nome, tels: [tel], nasc: -1, ult: -1, inicio: 0 }
}

/** Lê a lista de clientes com telefone de qualquer aba que tiver nome e telefone. */
export function lerContatosDaPlanilha(abas: { nome: string; linhas: string[][] }[]): LeituraContatos | { erro: string } {
  for (const aba of abas) {
    const m = mapear(aba.linhas)
    if (!m) continue
    const corpo = aba.linhas.slice(m.inicio).filter((l) => nomeValido(String(l[m.nome] ?? '')))
    // DDD mais comum, para quem veio sem DDD.
    const conta = new Map<string, number>()
    for (const l of corpo) {
      for (const j of m.tels) {
        const t = normalizarTelefone(l[j] ?? '')
        if (t) conta.set(t.slice(2, 4), (conta.get(t.slice(2, 4)) ?? 0) + 1)
      }
    }
    const dddPadrao = Array.from(conta.entries()).sort((a, b) => b[1] - a[1])[0]?.[0]
    const porTel = new Map<string, ContatoLido>()
    let semTelefone = 0
    let repetidos = 0
    for (const l of corpo) {
      const nomeBruto = String(l[m.nome] ?? '').replace(/\s+/g, ' ').trim()
      // Celular antes de fixo, na ordem das colunas.
      const opcoes = m.tels.map((j) => normalizarTelefone(l[j] ?? '', dddPadrao)).filter((t): t is string => !!t)
      const telefone = opcoes.find((t) => t.length === 13) ?? opcoes[0]
      if (!telefone) { semTelefone++; continue }
      const nome = nomeBruto === nomeBruto.toUpperCase() || nomeBruto === nomeBruto.toLowerCase() ? nomeProprio(nomeBruto.toLowerCase()) : nomeBruto
      const c: ContatoLido = {
        nome: nome.slice(0, 120),
        chave: chaveCliente(nomeBruto).slice(0, 120),
        telefone,
        nascimento: m.nasc >= 0 ? dataIso(l[m.nasc] ?? '') : null,
        ultimo: m.ult >= 0 ? dataIso(l[m.ult] ?? '') : null,
      }
      const antes = porTel.get(telefone)
      if (antes) {
        repetidos++
        if ((c.ultimo ?? '') <= (antes.ultimo ?? '')) continue
      }
      porTel.set(telefone, c)
    }
    if (porTel.size === 0) continue
    const cab = aba.linhas[m.inicio - 1] ?? []
    return {
      contatos: Array.from(porTel.values()),
      linhas: corpo.length,
      semTelefone,
      repetidos,
      colunas: { nome: String(cab[m.nome] ?? 'nome'), telefone: m.tels.map((j) => String(cab[j] ?? 'telefone')).join(' / ') },
    }
  }
  return { erro: 'Não achei as colunas de nome e telefone. Exporte a lista de clientes do seu sistema com o telefone (Excel ou CSV).' }
}
