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

/** O produto genérico do catálogo ("Produto vendido"): recebe o produto que não tem nome no catálogo. */
export const ehProdutoGenerico = (c: Pick<ItemCatalogo, 'nome' | 'natureza'>) => c.natureza === 'produto' && ehServicoDeProduto(c.nome)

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
    ? catalogo.filter((c) => c.natureza === 'produto' && !ehProdutoGenerico(c))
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
  if (tipo === 'produto') return catalogo.find(ehProdutoGenerico) ?? null
  return null
}

// ── Produtos do relatório ───────────────────────────────────────────────────

const ehProdutoDaLinha = (l: LinhaLida, tipos: Map<string, TipoItem>) => (l.tipo ?? tipos.get(normalizar(l.item)) ?? null) === 'produto'
const centavos = (v: number) => Math.round(v * 100) / 100
/** Nome do produto como o sistema escreve, sem espaços sobrando (até 80 letras). */
const nomeDoProduto = (s: string) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)

/**
 * Tira do nome do produto o nome do profissional que o PDF grudou nele
 * ("Carlos Demôi Pomada Demôi" → "Pomada Demôi"). Só tira quando o que sobra
 * é outro produto do mesmo relatório: "Pomada Demôi" (marca da casa) fica.
 */
export function limparProdutos(linhas: LinhaLida[], tipos: Map<string, TipoItem>, nomesEquipe: string[]): LinhaLida[] {
  const chaves = new Set<string>()
  for (const l of linhas) if (l.item && ehProdutoDaLinha(l, tipos)) chaves.add(normalizar(nomeDoProduto(l.item)))
  const nomes = Array.from(new Set(nomesEquipe.map((n) => normalizar(n)).filter((n) => n.length >= 3))).sort((a, b) => b.length - a.length)
  const limpo = new Map<string, string>()
  for (const k of Array.from(chaves)) {
    for (const n of nomes) {
      const sem = k.startsWith(`${n} `) ? k.slice(n.length + 1) : k.endsWith(` ${n}`) ? k.slice(0, -n.length - 1) : null
      if (sem && sem !== k && chaves.has(sem)) { limpo.set(k, sem); break }
    }
  }
  if (!limpo.size) return linhas
  return linhas.map((l) => {
    if (!l.item || !ehProdutoDaLinha(l, tipos)) return l
    const nome = nomeDoProduto(l.item)
    const alvo = limpo.get(normalizar(nome))
    if (!alvo) return l
    // a palavra do jeito que o sistema escreve, sem o nome do profissional
    const palavras = nome.split(' ')
    for (let i = 0; i < palavras.length; i++) {
      for (let j = palavras.length; j > i; j--) {
        const pedaco = palavras.slice(i, j).join(' ')
        if (normalizar(pedaco) === alvo) return { ...l, item: pedaco }
      }
    }
    return l
  })
}

/**
 * Os produtos que o relatório mostra e o catálogo ainda não tem: nome (como o
 * sistema escreve mais vezes) e o preço mais comum. Produto com nome parecido
 * no catálogo (nota 0,75 ou mais) já existe.
 */
export function produtosNovosDoRelatorio(linhas: LinhaLida[], tipos: Map<string, TipoItem>, catalogo: ItemCatalogo[], max = 80): { nome: string; preco: number | null }[] {
  const existentes = catalogo.filter((c) => c.natureza === 'produto' && !ehProdutoGenerico(c))
  const grupos = new Map<string, { nomes: Map<string, number>; precos: Map<number, number> }>()
  for (const l of linhas) {
    if (!l.item || !ehProdutoDaLinha(l, tipos)) continue
    const nome = nomeDoProduto(l.item)
    const k = normalizar(nome)
    if (k.length < 2 || !/[a-z]/.test(k)) continue
    if (existentes.some((c) => parecido(nome, c.nome) >= 0.75)) continue
    const g = grupos.get(k) ?? { nomes: new Map(), precos: new Map() }
    g.nomes.set(nome, (g.nomes.get(nome) ?? 0) + 1)
    const v = centavos(l.valor)
    if (v > 0) g.precos.set(v, (g.precos.get(v) ?? 0) + 1)
    grupos.set(k, g)
  }
  const maisVezes = <T,>(m: Map<T, number>): T | null => {
    let melhor: T | null = null
    let n = 0
    for (const [v, q] of Array.from(m.entries())) if (q > n) { n = q; melhor = v }
    return melhor
  }
  const novos: { nome: string; preco: number | null }[] = []
  for (const g of Array.from(grupos.values())) {
    const nome = maisVezes(g.nomes)
    if (!nome) continue
    // nomes quase iguais (uma letra a mais) viram um só
    if (novos.some((n) => parecido(n.nome, nome) >= 0.9)) continue
    novos.push({ nome, preco: maisVezes(g.precos) })
  }
  return novos.sort((a, b) => a.nome.localeCompare(b.nome)).slice(0, max)
}

/** Uma linha do quadro de resumo do relatório (por profissional). */
export type EntidadeResumo = { nome: string; valores: Partial<Record<'servicos' | 'produtos' | 'assinaturas' | 'bruto' | 'comissao', number | null>> }

/** Barbeiro cujos serviços lidos linha a linha não batem com o quadro de resumo. */
export type ForaDoQuadro = { barbeiro_id: string; nome: string; linhas: number; quadro: number }

/** Diferença que a trava aceita entre as linhas e o quadro: R$ 5 ou 3%, o que for maior. */
const FOLGA_QUADRO = { reais: 5, pct: 0.03 }

/**
 * Trava da leitura: os serviços de cada barbeiro, somados linha a linha, têm
 * de bater com o quadro de resumo do próprio relatório (no PDF da Agenda
 * Serviço batem ao centavo). Se não batem, a leitura juntou ou trocou
 * barbeiros (ex.: o nome de um, sozinho no pé da página, grudado no último
 * produto do anterior), e nada que sai das linhas pode mudar: vendas, pontos
 * e visitas dos clientes. Sem quadro, ou sem serviços nele, não trava.
 * Devolve quem não bateu, com os dois valores.
 */
export function foraDoQuadro(
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  entidades: EntidadeResumo[],
): ForaDoQuadro[] {
  const quadro = new Map<string, number>()
  for (const e of entidades) {
    const v = e.valores.servicos
    if (v === null || v === undefined || !Number.isFinite(Number(v))) continue
    const id = idDaEquipe(e.nome, equipe)
    if (id) quadro.set(id, centavos((quadro.get(id) ?? 0) + Number(v)))
  }
  if (!Array.from(quadro.values()).some((v) => v > 0)) return []
  // Serviço com certeza e linha sem tipo (pode ser serviço ou produto): o
  // quadro tem de cair entre os dois, para não travar à toa.
  const certas = new Map<string, number>()
  const talvez = new Map<string, number>()
  for (const l of linhas) {
    if (!l.prof || !(l.valor > 0)) continue
    const tipo = l.tipo ?? tipos.get(normalizar(l.item)) ?? null
    if (tipo !== 'servico' && tipo !== null) continue
    const id = idDaEquipe(l.prof, equipe)
    if (!id) continue
    const m = tipo === 'servico' ? certas : talvez
    m.set(id, centavos((m.get(id) ?? 0) + l.valor))
  }
  const out: ForaDoQuadro[] = []
  for (const p of equipe) {
    const q = quadro.get(p.id)
    if (q === undefined) continue
    const min = certas.get(p.id) ?? 0
    const max = centavos(min + (talvez.get(p.id) ?? 0))
    const folga = Math.max(FOLGA_QUADRO.reais, q * FOLGA_QUADRO.pct)
    if (q < min - folga) out.push({ barbeiro_id: p.id, nome: p.nome, linhas: min, quadro: q })
    else if (q > max + folga) out.push({ barbeiro_id: p.id, nome: p.nome, linhas: max, quadro: q })
  }
  return out
}

/**
 * A comissão dos produtos em %: a que o catálogo já usa nos produtos; sem
 * isso, a do quadro do relatório, numa linha só de produtos (ex.: "Demôi":
 * produtos R$ 105, comissão R$ 21 → 20%). Sem nenhum dos dois: null (o dono
 * põe no catálogo). O BarberMeta não inventa comissão.
 */
export function pctDosProdutos(catalogo: (ItemCatalogo & { comissao_pct?: number | string | null })[], entidades: EntidadeResumo[] = []): number | null {
  const vezes = new Map<number, number>()
  for (const c of catalogo) {
    if (c.natureza !== 'produto' || ehProdutoGenerico(c)) continue
    const p = Number(c.comissao_pct)
    if (c.comissao_pct === null || c.comissao_pct === undefined || c.comissao_pct === '' || !Number.isFinite(p) || p <= 0) continue
    vezes.set(p, (vezes.get(p) ?? 0) + 1)
  }
  if (vezes.size) return Array.from(vezes.entries()).sort((a, b) => b[1] - a[1])[0][0]
  for (const e of entidades) {
    const prod = Number(e.valores.produtos ?? 0)
    const serv = Number(e.valores.servicos ?? 0)
    const ass = Number(e.valores.assinaturas ?? 0)
    const com = Number(e.valores.comissao ?? 0)
    if (!(prod > 0) || serv > 0.004 || ass > 0.004 || !(com > 0)) continue
    const pct = Math.round((com / prod) * 1000) / 10
    if (pct >= 1 && pct <= 60) return pct
  }
  return null
}

/** Cliente do clube na linha (o sistema escreve "assinatura", "clube"...). */
const ehDoClube = (l: LinhaLida, tipos: Map<string, TipoItem>) =>
  (l.tipo ?? tipos.get(normalizar(l.item)) ?? null) === 'assinatura' || /\b(assinatura|assinante|clube)\b/i.test(l.item ?? '')

/**
 * O valor de cada produto como o sistema paga a comissão. Nas linhas o
 * produto aparece com o preço cheio; no quadro de resumo, já sem o desconto do
 * clube. A diferença de cada barbeiro sai dos produtos de clientes do clube
 * (ou de todos, se não der para saber quem é do clube), na mesma proporção,
 * e o último centavo acerta no maior: a soma fica igual ao quadro.
 * Devolve o valor líquido por posição da linha (só onde muda).
 */
export function liquidoDosProdutos(
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  quadro: Map<string, number>,
): Map<number, number> {
  const clube = new Set<string>()
  for (const l of linhas) {
    if (!ehDoClube(l, tipos)) continue
    const cliente = (l.visita ?? '').split('|')[1]
    if (cliente) clube.add(cliente)
  }
  const porBarbeiro = new Map<string, number[]>()
  linhas.forEach((l, i) => {
    if (!l.prof || !(l.valor > 0) || !ehProdutoDaLinha(l, tipos)) return
    const b = idDaEquipe(l.prof, equipe)
    if (!b) return
    const lista = porBarbeiro.get(b) ?? []
    lista.push(i)
    porBarbeiro.set(b, lista)
  })
  const out = new Map<number, number>()
  for (const [b, idx] of Array.from(porBarbeiro.entries())) {
    const alvo = quadro.get(b)
    if (alvo === undefined || !(alvo > 0)) continue
    const total = centavos(idx.reduce((t, i) => t + linhas[i].valor, 0))
    const desconto = centavos(total - alvo)
    // só desconto (o quadro menor que as linhas) e até metade do valor
    if (desconto <= 0.004 || desconto > total / 2) continue
    const doClube = idx.filter((i) => clube.has((linhas[i].visita ?? '').split('|')[1] ?? ''))
    const somaClube = doClube.reduce((t, i) => t + linhas[i].valor, 0)
    const alvos = doClube.length && somaClube + 0.004 >= desconto && desconto / somaClube <= 0.5 ? doClube : idx
    const base = alvos.reduce((t, i) => t + linhas[i].valor, 0)
    const fator = 1 - desconto / base
    for (const i of alvos) out.set(i, centavos(linhas[i].valor * fator))
    const soma = centavos(idx.reduce((t, i) => t + (out.get(i) ?? linhas[i].valor), 0))
    const resto = centavos(alvo - soma)
    if (resto !== 0) {
      const maior = alvos.reduce((m, i) => (linhas[i].valor > linhas[m].valor ? i : m), alvos[0])
      out.set(maior, centavos((out.get(maior) ?? linhas[maior].valor) + resto))
    }
  }
  return out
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
  /** Valor líquido do produto por posição da linha (sem o desconto do clube). */
  liquidos?: Map<number, number>,
): ExtraDoRelatorio[] {
  const por = new Map<string, ExtraDoRelatorio>()
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i]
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
    v.valores.push(Math.round((liquidos?.get(i) ?? l.valor) * 100) / 100)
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

// ── Conferência com o relatório do sistema ──────────────────────────────────

/** O que o relatório cobre: quem aparece nele, do primeiro ao último dia, e que extras ele mostra. */
export type CoberturaDoRelatorio = { barbeiros: string[]; inicio: string | null; fim: string | null; vistos: string[] }

/**
 * Quem o relatório cobre e de que dia a que dia. Só com isso dá para tirar
 * uma venda: barbeiro que não aparece no relatório, dia fora do período ou
 * extra que o relatório nunca mostra (nome diferente no sistema) ficam como
 * estão.
 */
export function coberturaDoRelatorio(
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  catalogo: ItemCatalogo[],
  hojeIso: string,
): CoberturaDoRelatorio {
  const barbeiros = new Set<string>()
  const vistos = new Set<string>()
  let inicio: string | null = null
  let fim: string | null = null
  for (const l of linhas) {
    if (!l.prof || !l.item || l.valor < 0) continue
    const data = dataDaLinha(l.data, hojeIso)
    if (!data || data > hojeIso) continue
    const barbeiroId = idDaEquipe(l.prof, equipe)
    if (!barbeiroId) continue
    barbeiros.add(barbeiroId)
    if (!inicio || data < inicio) inicio = data
    if (!fim || data > fim) fim = data
    const tipo = l.tipo ?? tipos.get(normalizar(l.item)) ?? null
    if (tipo === 'ignorar' || tipo === 'assinatura') continue
    const extra = extraDoItem(l.item, tipo, catalogo)
    if (extra) vistos.add(extra.id)
  }
  return { barbeiros: Array.from(barbeiros), inicio, fim, vistos: Array.from(vistos) }
}

/** O dia anterior: "2026-12-12" → "2026-12-11". */
export function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** Uma venda de extra já gravada (tocada pelo barbeiro, lançada pelo dono ou vinda de outro relatório). */
export type RegistroVenda = { id: string; colaboradorId: string; data: string; catalogoId: string | null; criadoEm: string; peloSistema: boolean }

export type EntradaVenda = { barbeiroId: string; data: string; catalogoId: string; quantidade: number; valores: number[] }
export type SaidaVenda = { barbeiroId: string; data: string; catalogoId: string; ids: string[] }
export type ConferenciaVendas = {
  /** Vendas que estão no relatório e faltam gravar. */
  entra: EntradaVenda[]
  /** Vendas gravadas a mais do que o relatório mostra (sai primeiro a tocada mais nova). */
  sai: SaidaVenda[]
  /** Extras com vendas gravadas no período que o relatório nunca mostra: ficam como estão. */
  naoAchados: string[]
  /** Dias em que o relatório manda (o ponto acompanha as vendas, mesmo lançado à mão). */
  conferidos: { barbeiroId: string; inicio: string; fim: string }[]
}

/**
 * Confere o relatório com as vendas gravadas. Falta → entra. Passa → sai
 * nos dias fechados (até ontem). Hoje só sai o que veio de um relatório lido
 * antes: o barbeiro pode ter tocado uma venda cuja comanda ainda não fechou
 * no sistema. Venda gravada depois da leitura do relatório nunca sai.
 */
export function conferirVendas(o: {
  extras: ExtraDoRelatorio[]
  registros: RegistroVenda[]
  cobertura: CoberturaDoRelatorio | null
  colabDoBarbeiro: Map<string, string>
  desde: string
  hojeIso: string
  lidoEm: string
  /** Produto genérico ("Produto vendido"): sai quando o relatório traz o produto com nome. */
  genericos?: string[]
  /** Todos os produtos do catálogo (para saber se o relatório mostra produto). */
  produtos?: string[]
}): ConferenciaVendas {
  const chave = (colab: string, data: string, cat: string) => `${colab}|${data}|${cat}`
  const gravadas = new Map<string, RegistroVenda[]>()
  for (const r of o.registros) {
    if (!r.catalogoId) continue
    const k = chave(r.colaboradorId, r.data, r.catalogoId)
    const lista = gravadas.get(k) ?? []
    lista.push(r)
    gravadas.set(k, lista)
  }

  const noRelatorio = new Map<string, number>()
  const entra: EntradaVenda[] = []
  for (const e of o.extras) {
    if (e.quantidade <= 0 || e.data < o.desde || e.data > o.hojeIso) continue
    const colab = o.colabDoBarbeiro.get(e.barbeiroId)
    if (!colab) continue
    const k = chave(colab, e.data, e.catalogoId)
    noRelatorio.set(k, (noRelatorio.get(k) ?? 0) + e.quantidade)
    const ja = gravadas.get(k)?.length ?? 0
    const falta = faltaGravar(e.quantidade, ja)
    if (falta > 0) {
      entra.push({
        barbeiroId: e.barbeiroId, data: e.data, catalogoId: e.catalogoId, quantidade: falta,
        valores: Array.from({ length: falta }, (_, i) => e.valores[ja + i] ?? e.valores[0] ?? 0),
      })
    }
  }

  const sai: SaidaVenda[] = []
  const naoAchados = new Set<string>()
  const conferidos: ConferenciaVendas['conferidos'] = []
  const c = o.cobertura
  const ontem = diaAnterior(o.hojeIso)
  const de = c?.inicio ? (c.inicio > o.desde ? c.inicio : o.desde) : null
  const ate = c?.fim ? (c.fim < ontem ? c.fim : ontem) : null
  const temFechados = Boolean(de && ate && de <= ate)
  // Hoje só sai venda a mais que veio de um relatório lido antes: a que o
  // barbeiro tocou fica (a comanda pode ainda não ter fechado no sistema).
  const cobreHoje = Boolean(de && c?.fim && c.fim >= o.hojeIso && de <= o.hojeIso)
  if (c && de && (temFechados || cobreHoje)) {
    const vistos = new Set(c.vistos)
    const genericos = new Set(o.genericos ?? [])
    const mostraProduto = (o.produtos ?? []).some((p) => vistos.has(p))
    const barbeiroDoColab = new Map<string, string>()
    for (const b of c.barbeiros) {
      const colab = o.colabDoBarbeiro.get(b)
      if (!colab) continue
      barbeiroDoColab.set(colab, b)
      if (temFechados && ate) conferidos.push({ barbeiroId: b, inicio: de, fim: ate })
    }
    for (const [k, lista] of Array.from(gravadas.entries())) {
      const [colab, data, cat] = k.split('|')
      const barbeiroId = barbeiroDoColab.get(colab)
      if (!barbeiroId) continue
      const fechado = Boolean(temFechados && ate && data >= de && data <= ate)
      const hoje = cobreHoje && data === o.hojeIso
      if (!fechado && !hoje) continue
      if (!vistos.has(cat) && !(genericos.has(cat) && mostraProduto)) {
        naoAchados.add(cat)
        continue
      }
      const excesso = lista.length - (noRelatorio.get(k) ?? 0)
      if (excesso <= 0) continue
      const ids = lista
        .filter((r) => r.criadoEm < o.lidoEm && (fechado || r.peloSistema))
        .sort((a, b) => Number(a.peloSistema) - Number(b.peloSistema) || b.criadoEm.localeCompare(a.criadoEm))
        .slice(0, excesso)
        .map((r) => r.id)
      if (ids.length) sai.push({ barbeiroId, data, catalogoId: cat, ids })
    }
    sai.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
  }
  return { entra, sai, naoAchados: Array.from(naoAchados), conferidos }
}

/**
 * O ponto de um serviço ligado ao Turbo num dia conferido com o relatório:
 * acompanha as vendas, mesmo que alguém tenha lançado à mão um número maior.
 */
export function pontoConferido(
  existente: { quantidade: number; lancado_por: string | null } | null,
  vendas: number,
): { acao: 'manter' } | { acao: 'gravar'; quantidade: number } | { acao: 'apagar' } {
  if (vendas > 0) {
    if (existente && existente.lancado_por === 'vendas' && Number(existente.quantidade) === vendas) return { acao: 'manter' }
    return { acao: 'gravar', quantidade: vendas }
  }
  return existente ? { acao: 'apagar' } : { acao: 'manter' }
}

// ── Valor e comissão iguais ao relatório ────────────────────────────────────

/** Uma venda gravada com os valores (para acertar com o relatório). */
export type RegistroComValor = RegistroVenda & {
  peloDono: boolean
  preco: number | null
  comissao: number | null
  assinante: boolean
  descontoPct: number
}
/** O que o catálogo diz do item: preço cheio e a comissão (em % ou em R$ fixo). */
export type ValorDoCatalogo = { preco: number | null; pct: number | null; fixa: number | null; produto: boolean }
export type AcertoValor = { id: string; preco: number; comissao: number; assinante: boolean; desconto_pct: number; pelo_dono: boolean }

/**
 * Deixa cada venda com o valor do relatório: o preço que o cliente pagou
 * (com o desconto do clube) e a comissão desse valor, pela regra do catálogo
 * (% ou R$ fixo). O BarberMeta não calcula comissão por conta própria: usa a
 * do catálogo do dono. Nos produtos, o último centavo acerta no maior, para a
 * comissão somar igual à do sistema.
 *
 * Linha do relatório que custa bem mais que o extra (um combo "Corte +
 * Lanbena") não muda o valor da venda. Venda que o barbeiro tocou depois da
 * leitura só é usada se faltar venda antiga para casar.
 */
export function acertarValores(o: {
  extras: ExtraDoRelatorio[]
  registros: RegistroComValor[]
  colabDoBarbeiro: Map<string, string>
  catalogo: Map<string, ValorDoCatalogo>
  desde: string
  hojeIso: string
  lidoEm: string
}): AcertoValor[] {
  const grupos = new Map<string, RegistroComValor[]>()
  for (const r of o.registros) {
    if (!r.catalogoId) continue
    const k = `${r.colaboradorId}|${r.data}|${r.catalogoId}`
    const l = grupos.get(k) ?? []
    l.push(r)
    grupos.set(k, l)
  }
  type Par = { r: RegistroComValor; v: number; cat: ValorDoCatalogo; colab: string; comissao: number }
  const pares: Par[] = []
  for (const e of o.extras) {
    if (e.data < o.desde || e.data > o.hojeIso) continue
    const colab = o.colabDoBarbeiro.get(e.barbeiroId)
    const cat = o.catalogo.get(e.catalogoId)
    if (!colab || !cat) continue
    const lista = (grupos.get(`${colab}|${e.data}|${e.catalogoId}`) ?? []).slice().sort((a, b) => {
      const ea = Number(a.criadoEm < o.lidoEm || a.peloSistema)
      const eb = Number(b.criadoEm < o.lidoEm || b.peloSistema)
      return eb - ea || (b.preco ?? 0) - (a.preco ?? 0) || a.criadoEm.localeCompare(b.criadoEm)
    })
    const valores = e.valores.slice().sort((a, b) => b - a)
    for (let i = 0; i < Math.min(lista.length, valores.length); i++) {
      const v = centavos(valores[i])
      if (!(v > 0)) continue
      if (cat.preco !== null && cat.preco > 0 && v > cat.preco * 1.3 + 0.004) continue // combo: o valor não é só do extra
      const comissao = cat.pct !== null ? centavos((v * cat.pct) / 100) : cat.fixa !== null ? cat.fixa : lista[i].comissao ?? 0
      pares.push({ r: lista[i], v, cat, colab, comissao })
    }
  }
  // produtos: a comissão soma igual à do sistema (o último centavo no maior)
  const porPct = new Map<string, Par[]>()
  for (const p of pares) {
    if (!p.cat.produto || p.cat.pct === null) continue
    const k = `${p.colab}|${p.cat.pct}`
    porPct.set(k, [...(porPct.get(k) ?? []), p])
  }
  for (const lista of Array.from(porPct.values())) {
    const pct = lista[0].cat.pct as number
    const ideal = centavos((lista.reduce((t, p) => t + p.v, 0) * pct) / 100)
    const resto = centavos(ideal - lista.reduce((t, p) => t + p.comissao, 0))
    if (resto !== 0) {
      const maior = lista.reduce((m, p) => (p.v > m.v ? p : m), lista[0])
      maior.comissao = centavos(maior.comissao + resto)
    }
  }
  const out: AcertoValor[] = []
  for (const p of pares) {
    const cheio = p.cat.preco
    const desconto = cheio !== null && cheio > p.v + 0.004 ? Math.min(99.99, centavos((1 - p.v / cheio) * 100)) : 0
    const a: AcertoValor = { id: p.r.id, preco: p.v, comissao: p.comissao, assinante: desconto > 0, desconto_pct: desconto, pelo_dono: p.r.peloSistema ? false : p.r.peloDono }
    const igual = (x: number | null, y: number) => x !== null && Math.abs(x - y) < 0.005
    if (igual(p.r.preco, a.preco) && igual(p.r.comissao, a.comissao) && p.r.assinante === a.assinante && igual(p.r.descontoPct, a.desconto_pct) && p.r.peloDono === a.pelo_dono) continue
    out.push(a)
  }
  return out
}
