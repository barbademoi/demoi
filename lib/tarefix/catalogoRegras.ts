import { categoriaDe, comissaoEmReais, RAPIDO_POR_PADRAO, type CategoriaServico, type Clube } from '@/lib/tarefix/planoVendasRegras'

/**
 * EXTRAFIX · catálogo da barbearia: cada serviço extra e cada produto, com o
 * preço cobrado do cliente e a comissão do barbeiro (R$ fixo ou % do preço).
 * Os planos dos barbeiros copiam daqui o nome, o preço, a comissão, se é
 * rápido e a frase própria (regras puras, sem banco).
 */

export type Natureza = 'servico' | 'produto'

export type ItemCatalogo = {
  id: string
  empresa_id: string
  nome: string
  natureza: Natureza
  preco: number | string | null
  comissao_pct: number | string | null
  comissao: number | string | null
  rapido: boolean
  frase: string | null
  ativo: boolean
  ordem: number
  /** Já vem incluso na assinatura do clube (o assinante não paga). */
  incluso_clube?: boolean
}

export type DadosCatalogo = {
  id?: string
  nome: string
  natureza: Natureza
  preco: number | null
  /** 'pct' = % do preço · 'valor' = R$ fixo por venda */
  modo: 'pct' | 'valor'
  comissao: number | null
  rapido: boolean
  frase: string
  ativo: boolean
}

const num = (v: unknown): number | null => {
  const n = Number(v)
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n
}

/**
 * Lê o número que o dono digitou num campo de texto: aceita vírgula ou ponto
 * nos centavos ("49,90", "49.90"), "R$" e "%" na frente/atrás e milhar com
 * ponto ("1.500" ou "1.234,56"). Vazio ou inválido → null.
 */
export function lerValor(texto: string): number | null {
  let t = (texto ?? '').replace(/R\$/gi, '').replace(/[\s%]/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '')
  if (!/^\d*\.?\d*$/.test(t) || t === '.') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

/** Número para o campo de texto, no jeito brasileiro (49.9 → "49,90"; 50 → "50"; 12.5% → "12,5"). */
export function valorParaTexto(v: number | null, reais = false): string {
  if (v === null || !Number.isFinite(v)) return ''
  const quebrado = Math.round(v * 100) % 100 !== 0
  return v.toLocaleString('pt-BR', { useGrouping: false, minimumFractionDigits: reais && quebrado ? 2 : 0, maximumFractionDigits: 2 })
}

/** Comissão em R$ de uma venda do item do catálogo. */
export function comissaoDoCatalogo(c: Pick<ItemCatalogo, 'preco' | 'comissao_pct' | 'comissao'>): number | null {
  return comissaoEmReais(num(c.preco), num(c.comissao_pct), num(c.comissao))
}

export type LinhaCatalogo = Omit<ItemCatalogo, 'id' | 'empresa_id' | 'ordem'>

/** Confere o formulário e devolve a linha a gravar (ou o erro em português simples). */
export function validarCatalogo(d: DadosCatalogo): { ok: true; linha: LinhaCatalogo } | { ok: false; erro: string } {
  const nome = (d.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  if (nome.length < 2) return { ok: false, erro: 'Diga o nome do serviço ou produto.' }
  const natureza: Natureza = d.natureza === 'produto' ? 'produto' : 'servico'
  const preco = num(d.preco)
  if (preco === null || preco <= 0 || preco > 99999) return { ok: false, erro: 'Qual é o preço para o cliente? (em R$)' }
  const valor = num(d.comissao)
  if (valor === null || valor <= 0) return { ok: false, erro: 'Quanto o barbeiro ganha por venda?' }
  const modo = d.modo === 'valor' ? 'valor' : 'pct'
  if (modo === 'pct' && valor > 100) return { ok: false, erro: 'A comissão em % vai de 1 a 100.' }
  if (modo === 'valor' && valor > preco) return { ok: false, erro: 'A comissão não pode ser maior que o preço.' }
  return {
    ok: true,
    linha: {
      nome,
      natureza,
      preco: Math.round(preco * 100) / 100,
      comissao_pct: modo === 'pct' ? Math.round(valor * 100) / 100 : null,
      comissao: modo === 'valor' ? Math.round(valor * 100) / 100 : null,
      rapido: natureza === 'produto' ? true : Boolean(d.rapido),
      frase: (d.frase ?? '').trim().slice(0, 240) || null,
      ativo: d.ativo !== false,
    },
  }
}

/** O que um item do plano copia do catálogo. */
export function camposParaPlano(c: LinhaCatalogo | ItemCatalogo) {
  return {
    titulo: c.nome,
    preco: num(c.preco),
    comissao: comissaoDoCatalogo(c),
    natureza: c.natureza,
    rapido: c.natureza === 'produto' ? false : c.rapido,
    dica: c.frase,
  }
}

/** Sugestões para começar (o dono só põe o preço). Comissão: serviços 50%, produtos 15%. */
export const SUGESTOES_CATALOGO: { nome: string; natureza: Natureza; pct: number }[] = [
  { nome: 'Depilação nasal', natureza: 'servico', pct: 50 },
  { nome: 'Sobrancelha', natureza: 'servico', pct: 50 },
  { nome: 'Máscara de cravos (nariz)', natureza: 'servico', pct: 50 },
  { nome: 'Hidratação capilar', natureza: 'servico', pct: 50 },
  { nome: 'Barboterapia (toalha quente)', natureza: 'servico', pct: 50 },
  { nome: 'Pigmentação de barba', natureza: 'servico', pct: 50 },
  { nome: 'Limpeza de pele', natureza: 'servico', pct: 50 },
  { nome: 'Selagem', natureza: 'servico', pct: 50 },
  { nome: 'Pomada', natureza: 'produto', pct: 15 },
  { nome: 'Óleo para barba', natureza: 'produto', pct: 15 },
  { nome: 'Balm para barba', natureza: 'produto', pct: 15 },
  { nome: 'Shampoo', natureza: 'produto', pct: 15 },
]

/** Serviço feito na hora? (sugestão pelo nome; o dono pode mudar) */
export function rapidoPeloNome(nome: string): boolean {
  const c = categoriaDe(nome, 'servico') as CategoriaServico
  return RAPIDO_POR_PADRAO[c] ?? true
}

/** Junta ao item do plano o que só o catálogo sabe: incluso no clube e comissão em %. */
export function comCatalogo<T extends { catalogo_id?: string | null }>(itens: T[], catalogo: Pick<ItemCatalogo, 'id' | 'incluso_clube' | 'comissao_pct'>[]): (T & { incluso_clube?: boolean; comissao_por_pct?: boolean })[] {
  const porId = new Map(catalogo.map((c) => [c.id, c]))
  return itens.map((i) => {
    const c = i.catalogo_id ? porId.get(i.catalogo_id) : undefined
    return c ? { ...i, incluso_clube: Boolean(c.incluso_clube), comissao_por_pct: num(c.comissao_pct) !== null } : i
  })
}

/** Clube de assinatura da barbearia (null = o dono ainda não respondeu). */
export function clubeDaEmpresa(e: { clube?: boolean | null; clube_desconto_pct?: number | string | null; clube_desconto_produtos_pct?: number | string | null }): Clube | null {
  const pct = (v: unknown) => Math.min(100, Math.max(0, Number(v ?? 0) || 0))
  const produtos = e.clube_desconto_produtos_pct === null || e.clube_desconto_produtos_pct === undefined || e.clube_desconto_produtos_pct === '' ? null : pct(e.clube_desconto_produtos_pct)
  if (e.clube === true) return { ativo: true, descontoPct: pct(e.clube_desconto_pct), descontoProdutosPct: produtos }
  if (e.clube === false) return { ativo: false, descontoPct: 0, descontoProdutosPct: null }
  return null
}

/**
 * Item novo do catálogo → linhas para os planos da equipe. Entra no plano de
 * cada barbeiro (ativo, não dono) que já tem plano com alguma venda ativa,
 * com meta de 1 no mês, no fim da lista. Fica de fora: quem não tem plano
 * (o "Montar com o catálogo" já pega tudo), quem foi tirado das vendas (todos
 * os itens pausados) e quem já tem o item.
 */
export function linhasParaPlanos(
  item: Pick<ItemCatalogo, 'id' | 'nome' | 'natureza' | 'preco' | 'comissao_pct' | 'comissao' | 'rapido' | 'frase' | 'ativo'>,
  empresaId: string,
  colaboradores: string[],
  doPlano: { colaborador_id: string; catalogo_id: string | null; ativo: boolean; ordem: number | null }[],
) {
  if (!item.ativo) return []
  return colaboradores.flatMap((id) => {
    const dele = doPlano.filter((i) => i.colaborador_id === id)
    if (!dele.some((i) => i.ativo) || dele.some((i) => i.catalogo_id === item.id)) return []
    const ordem = Math.max(-1, ...dele.map((i) => i.ordem ?? 0)) + 1
    return [{ ...camposParaPlano(item as ItemCatalogo), empresa_id: empresaId, colaborador_id: id, catalogo_id: item.id, tipo: 'mes' as const, dias_semana: [] as number[], meta_mes: 1, ativo: true, ordem }]
  })
}
