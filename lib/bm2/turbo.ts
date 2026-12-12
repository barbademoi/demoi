/**
 * BARBERMETA 2.0 · TURBO DE VENDAS (regras puras).
 *
 * O Turbo é o antigo Extrafix dentro do 2.0: o plano de extras de cada
 * barbeiro, ligado à campanha de pontos. Cada venda de extra (o barbeiro
 * tocando, o dono corrigindo ou o relatório do sistema) vira ponto no serviço
 * correspondente da campanha, sem o barbeiro lançar duas vezes.
 *
 * Aqui ficam só as contas e as comparações de nome (servem no teste e no
 * servidor). A gravação está em turboServidor.ts.
 */
import { normalizar } from './arquivoPartes'
import { idDaEquipe, type LinhaLida, type TipoItem } from './arquivoReceita'

export { NOME_TURBO, NOME_TAREFAS } from './nomesApps'

/** "05/12" ou "05/12/2026" → "2026-12-05" (sem ano: o mais recente até hoje). */
export function dataDaLinha(data: string, hojeIso: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec((data ?? '').trim())
  if (!m) return null
  const dia = Number(m[1])
  const mes = Number(m[2])
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null
  const iso = (a: number) => `${a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
  if (m[3]) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]))
  const ano = Number(hojeIso.slice(0, 4))
  return iso(ano) <= hojeIso ? iso(ano) : iso(ano - 1)
}

/** Palavras que não ajudam a reconhecer um serviço. */
const PARADAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'so', 'com', 'sem', 'na', 'no', 'em', 'a', 'o', 'para', 'pra', 'mais', 'c'])
/** Palavras que aparecem em muitos serviços: sozinhas não bastam para casar dois nomes. */
const GENERICAS = new Set(['capilar', 'cabelo', 'barba', 'corte', 'facial', 'masculino', 'masculina', 'simples', 'completo', 'completa', 'express', 'servico', 'extra', 'tratamento'])

export function tokens(nome: string): string[] {
  return normalizar(nome ?? '').split(' ').filter((t) => t.length > 1 && !PARADAS.has(t))
}

/** "depi" casa com "depilacao"; "hidrata" com "hidratacao" (prefixo de 4 letras ou mais). */
function mesmoToken(a: string, b: string): boolean {
  if (a === b) return true
  const [curto, longo] = a.length <= b.length ? [a, b] : [b, a]
  return curto.length >= 4 && longo.startsWith(curto)
}

/**
 * Quanto dois nomes de serviço se parecem, de 0 a 1: a média de quanto de
 * cada um aparece no outro. Precisa casar ao menos uma palavra que não seja
 * genérica ("Pigmentação capilar" não casa com "Hidratação capilar").
 */
export function parecido(a: string, b: string): number {
  const ta = tokens(a)
  const tb = tokens(b)
  if (ta.length === 0 || tb.length === 0) return 0
  const casadosA = ta.filter((x) => tb.some((y) => mesmoToken(x, y)))
  if (!casadosA.some((t) => !GENERICAS.has(t))) return 0
  const casadosB = tb.filter((y) => ta.some((x) => mesmoToken(x, y)))
  return (casadosA.length / ta.length + casadosB.length / tb.length) / 2
}

export const PARECIDO_MINIMO = 0.5

/** Chave de um serviço da campanha (o nome sem acento nem pontuação). */
export const chaveServico = (nome: string) => normalizar(nome ?? '')

export type ItemCatalogo = { id: string; nome: string; natureza: 'servico' | 'produto' | string | null; preco?: number | string | null; ordem?: number | null }
export type ServicoCampanha = { id: string; nome: string; pontos: number }

const ehServicoDeProduto = (nome: string) => tokens(nome).some((t) => mesmoToken(t, 'produto') || mesmoToken(t, 'produtos'))

/**
 * Em que serviço da campanha cada extra do catálogo pontua. Produto vai para
 * o serviço "Produto vendido" (ou o que tiver "produto" no nome). Sem nada
 * parecido: null (a venda não pontua).
 */
export function servicoDoExtra(extra: ItemCatalogo, servicos: ServicoCampanha[]): ServicoCampanha | null {
  if (extra.natureza === 'produto') {
    const p = servicos.find((s) => ehServicoDeProduto(s.nome))
    if (p) return p
  }
  let melhor: ServicoCampanha | null = null
  let nota = 0
  for (const s of servicos) {
    if (ehServicoDeProduto(s.nome) && extra.natureza !== 'produto') continue
    const n = parecido(extra.nome, s.nome)
    if (n > nota) { nota = n; melhor = s }
  }
  return nota >= PARECIDO_MINIMO ? melhor : null
}

/**
 * Qual extra do catálogo é um item do relatório. Tenta o nome inteiro; se não
 * casar bem, olha cada parte de um combo ("Corte + Barba + Lanbena").
 */
export function extraDoItem(item: string, tipo: TipoItem | null | undefined, catalogo: ItemCatalogo[]): ItemCatalogo | null {
  const candidatos = tipo === 'produto'
    ? catalogo.filter((c) => c.natureza === 'produto')
    : catalogo.filter((c) => c.natureza !== 'produto')
  const melhorPara = (nome: string) => {
    let m: ItemCatalogo | null = null
    let nota = 0
    for (const c of candidatos) {
      const n = parecido(nome, c.nome)
      if (n > nota || (n === nota && m && (c.ordem ?? 0) < (m.ordem ?? 0))) { nota = n; m = c }
    }
    return { m, nota }
  }
  const inteiro = melhorPara(item)
  if (inteiro.m && inteiro.nota >= 0.75) return inteiro.m
  const partes = (item ?? '').split(/\s*[+,/&]\s*|\s+e\s+/i).map((p) => p.trim()).filter(Boolean)
  if (partes.length > 1) {
    let m: ItemCatalogo | null = null
    let nota = 0
    for (const p of partes) {
      const r = melhorPara(p)
      if (r.m && r.nota > nota) { nota = r.nota; m = r.m }
    }
    if (m && nota >= PARECIDO_MINIMO) return m
  }
  if (inteiro.m && inteiro.nota >= PARECIDO_MINIMO) return inteiro.m
  // Produto sem nome no catálogo: cai no produto genérico ("Produto vendido").
  if (tipo === 'produto') return candidatos.find((c) => ehServicoDeProduto(c.nome)) ?? null
  return null
}

/** Uma venda de extra achada no relatório: barbeiro, dia, extra e quantas. */
export type ExtraDoRelatorio = { barbeiroId: string; data: string; catalogoId: string; quantidade: number; valores: number[] }

/**
 * As vendas de extras de cada barbeiro em cada dia, tiradas das linhas do
 * relatório. Linha sem barbeiro reconhecido, sem data, futura ou de item que
 * não é extra fica de fora.
 */
export function extrasDasLinhas(
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  catalogo: ItemCatalogo[],
  hojeIso: string,
  desdeIso: string,
): ExtraDoRelatorio[] {
  const por = new Map<string, ExtraDoRelatorio>()
  for (const l of linhas) {
    if (!l.prof || !l.item || l.valor < 0) continue
    const tipo = l.tipo ?? tipos.get(normalizar(l.item)) ?? null
    if (tipo === 'ignorar' || tipo === 'assinatura') continue
    const data = dataDaLinha(l.data, hojeIso)
    if (!data || data > hojeIso || data < desdeIso) continue
    const barbeiroId = idDaEquipe(l.prof, equipe)
    if (!barbeiroId) continue
    const extra = extraDoItem(l.item, tipo, catalogo)
    if (!extra) continue
    const k = `${barbeiroId}|${data}|${extra.id}`
    const v = por.get(k) ?? { barbeiroId, data, catalogoId: extra.id, quantidade: 0, valores: [] }
    v.quantidade += 1
    v.valores.push(Math.round(l.valor * 100) / 100)
    por.set(k, v)
  }
  return Array.from(por.values()).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
}

/**
 * O que fazer com o ponto de um serviço ligado ao Turbo num dia, sabendo
 * quantas vendas existem. Lançamento à mão maior que as vendas fica como
 * está: nunca conta em dobro e nunca tira o que alguém lançou. À mão igual às
 * vendas são as mesmas vendas: passa a ser automático (desfazer uma venda
 * tira o ponto).
 */
export function pontoDoDia(
  existente: { quantidade: number; lancado_por: string | null } | null,
  vendas: number,
): { acao: 'manter' } | { acao: 'gravar'; quantidade: number } | { acao: 'apagar' } {
  if (existente && existente.lancado_por !== 'vendas') {
    const q = Number(existente.quantidade)
    if (q > vendas) return { acao: 'manter' }
    if (q === vendas) return vendas > 0 ? { acao: 'gravar', quantidade: vendas } : { acao: 'manter' }
  }
  if (vendas > 0) {
    if (existente && existente.lancado_por === 'vendas' && Number(existente.quantidade) === vendas) return { acao: 'manter' }
    return { acao: 'gravar', quantidade: vendas }
  }
  return existente ? { acao: 'apagar' } : { acao: 'manter' }
}

/** Quantas vendas do relatório ainda faltam gravar (o que o barbeiro já tocou não repete). */
export const faltaGravar = (doRelatorio: number, jaGravadas: number) => Math.max(0, doRelatorio - jaGravadas)

/** Texto do aviso ao barbeiro: "2 Lanbena só nariz, 1 Depilação Nasal". */
export function listaDeVendas(itens: { nome: string; quantidade: number }[]): string {
  const juntos = new Map<string, number>()
  for (const i of itens) juntos.set(i.nome, (juntos.get(i.nome) ?? 0) + i.quantidade)
  const lista = Array.from(juntos.entries()).sort((a, b) => b[1] - a[1]).map(([n, q]) => `${q} ${n}`)
  if (lista.length <= 1) return lista.join('')
  return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`
}
