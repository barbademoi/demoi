/**
 * COMBOS DE APPS · a esteira de quem já é cliente.
 * Um pedido só leva um ou vários apps para a conta logada, com o preço de
 * cliente (o Extrafix fica sempre em R$ 67 para quem já tem outro app) e
 * desconto quando leva mais de um. Regras puras: a página, o formulário e o
 * servidor usam as mesmas.
 */

export type ItemCombo = 'barbermeta' | 'tarefix' | 'extrafix' | 'brindoleta'
export const ITENS_COMBO: ItemCombo[] = ['barbermeta', 'tarefix', 'extrafix', 'brindoleta']

export type InfoItem = {
  nome: string
  /** preço de cliente, em centavos */
  centavos: number
  /** "1 ano" ou "sem prazo" */
  prazo: string
  /** uma linha do que resolve */
  texto: string
  cor: string
  corTexto: string
}

export const ITEM: Record<ItemCombo, InfoItem> = {
  barbermeta: {
    nome: 'BarberMeta',
    centavos: 9700,
    prazo: '1 ano',
    texto: 'Metas, ranking e premiação da equipe. Já vem com Brindoleta, Financeiro e Feedback Premiado.',
    cor: '#F4B942',
    corTexto: '#101828',
  },
  tarefix: {
    nome: 'Tarefix',
    centavos: 4700,
    prazo: '1 ano',
    texto: 'Tarefas da equipe no celular, com horário e prova com foto. Você vê quem cumpriu.',
    cor: '#6E56FF',
    corTexto: '#FFFFFF',
  },
  extrafix: {
    nome: 'Extrafix',
    centavos: 6700,
    prazo: '1 ano',
    texto: 'Lembra o barbeiro de oferecer os extras, com a frase pronta, e a comissão sai pronta no fim do mês.',
    cor: '#39FF14',
    corTexto: '#0B0B0C',
  },
  brindoleta: {
    nome: 'Brindoleta',
    centavos: 4700,
    prazo: 'sem prazo',
    texto: 'Roleta de brindes no QR Code: o cliente gira, volta para buscar o prêmio e traz amigo.',
    cor: '#D8FF00',
    corTexto: '#11110F',
  },
}

/** Desconto do combo (%): 1 app, preço cheio; 2 apps, 15%; 3 ou mais, 20%. */
export function descontoDoCombo(quantos: number): number {
  return quantos >= 3 ? 20 : quantos === 2 ? 15 : 0
}

/** Os itens válidos, sem repetir e na ordem de sempre. O BarberMeta já inclui a Brindoleta. */
export function limparItens(v: unknown): ItemCombo[] {
  const lista = Array.isArray(v) ? v : []
  const itens = ITENS_COMBO.filter((i) => lista.includes(i))
  return itens.includes('barbermeta') ? itens.filter((i) => i !== 'brindoleta') : itens
}

/** Arredonda para o valor em reais terminado em 7 mais perto (R$ 96,90 → R$ 97; R$ 128,80 → R$ 127). */
export function terminadoEm7(centavos: number): number {
  const reais = centavos / 100
  const baixo = Math.floor((reais - 7) / 10) * 10 + 7
  const alto = baixo + 10
  return (reais - baixo <= alto - reais ? baixo : alto) * 100
}

export type PrecoCombo = {
  /** soma dos preços de cliente */
  cheio: number
  /** o que paga */
  centavos: number
  /** desconto em % (0 quando é um app só) */
  pct: number
  /** quanto economiza */
  economia: number
}

/** Preço do combo: a soma com o desconto, arredondado para terminar em 7 (nunca acima da soma). */
export function precoDoCombo(itensBrutos: readonly ItemCombo[]): PrecoCombo {
  const itens = limparItens(itensBrutos)
  const cheio = itens.reduce((s, i) => s + ITEM[i].centavos, 0)
  const pct = descontoDoCombo(itens.length)
  if (!pct) return { cheio, centavos: cheio, pct: 0, economia: 0 }
  const centavos = Math.min(cheio - 100, terminadoEm7(Math.round(cheio * (1 - pct / 100))))
  return { cheio, centavos, pct, economia: cheio - centavos }
}

const juntar = (nomes: string[]) => (nomes.length <= 1 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`)

/** "Tarefix e Extrafix" */
export function nomeDoCombo(itens: readonly ItemCombo[]): string {
  return juntar(limparItens(itens).map((i) => ITEM[i].nome))
}

/** O texto do item no checkout da InfinitePay e na fatura. */
export function descricaoDoCombo(itens: readonly ItemCombo[]): string {
  const l = limparItens(itens)
  if (l.length === 1) return l[0] === 'brindoleta' ? 'Brindoleta · roleta de brindes (sem prazo)' : `${ITEM[l[0]].nome} · 1 ano de acesso`
  return `Combo ${l.map((i) => ITEM[i].nome).join(' + ')}`
}

/** De qual marca é a tela: um app só sai com as cores dele; o combo, com as do BarberMeta. */
export function marcaDoCombo(itens: readonly ItemCombo[]): 'tarefix' | 'extrafix' | 'barbermeta' {
  const l = limparItens(itens)
  if (l.length === 1 && (l[0] === 'tarefix' || l[0] === 'extrafix')) return l[0]
  return 'barbermeta'
}

/** Combos prontos para oferecer a partir do que a conta ainda pode comprar (o maior primeiro). */
export function combosSugeridos(disponiveis: readonly ItemCombo[]): { itens: ItemCombo[]; preco: PrecoCombo }[] {
  const d = limparItens(disponiveis)
  if (d.length < 2) return []
  const lista: ItemCombo[][] = [d]
  // os pares, com o Extrafix (o que mais vende) primeiro
  const pares: ItemCombo[][] = []
  for (let a = 0; a < d.length; a++) for (let b = a + 1; b < d.length; b++) pares.push([d[a], d[b]])
  pares.sort((x, y) => Number(y.includes('extrafix')) - Number(x.includes('extrafix')))
  if (d.length > 2) lista.push(...pares.slice(0, 2))
  return lista.map((itens) => ({ itens, preco: precoDoCombo(itens) }))
}

/** "R$ 97" (sem centavos quando é redondo) */
export function reaisCombo(centavos: number): string {
  const r = centavos / 100
  return Number.isInteger(r) ? `R$ ${r}` : `R$ ${r.toFixed(2).replace('.', ',')}`
}

/** O que o pedido do combo guarda (vendas.detalhes). */
export type DetalhesCombo = {
  tipo: 'combo'
  itens: ItemCombo[]
  /** os itens já liberados (liberar de novo não dobra nada) */
  feitos?: ItemCombo[]
  /** validades gravadas na liberação (AAAA-MM-DD ou ISO) */
  ate?: Partial<Record<ItemCombo, string | null>>
}

export const ehDetalhesCombo = (d: unknown): d is DetalhesCombo => Boolean(d && typeof d === 'object' && (d as { tipo?: unknown }).tipo === 'combo')
