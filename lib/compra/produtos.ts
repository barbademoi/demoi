import { LIMITE_UNIDADES, limparApps, validarNomeUnidade, type AppUnidade } from '@/lib/tarefix/unidades'
import { ITEM, limparItens, type DetalhesCombo } from './combo'
import { PRECO_UNIDADE_BM, type DetalhesUnidadeBM } from '@/lib/unidadesBM/regras'

/**
 * CHECKOUT PRÓPRIO · os produtos vendidos fora da Hotmart.
 * O Extrafix tem o módulo dele (lib/tarefix/extrafixCheckout, preço pela
 * data do lançamento). Aqui ficam o Tarefix, o BarberMeta, o Plus e a
 * unidade extra do Tarefix e o combo de apps (um ou vários apps para quem já
 * é cliente, lib/compra/combo), que usam a MESMA InfinitePay (Pix ou cartão)
 * e a mesma tabela de vendas.
 * Regras puras: o formulário e o servidor usam as mesmas.
 */

export type ProdutoCompra = 'tarefix' | 'barbermeta' | 'plus' | 'unidade' | 'combo' | 'unidade-bm'
export const PRODUTOS_COMPRA: ProdutoCompra[] = ['tarefix', 'barbermeta', 'plus', 'unidade', 'combo', 'unidade-bm']

export type InfoProduto = {
  nome: string
  centavos: number
  /** "R$ 97" */
  rotulo: string
  /** o que aparece no checkout da InfinitePay e na fatura */
  descricao: string
  /** curto, para o botão e o resumo */
  resumo: string
  /** cor de destaque (botões e títulos) e a cor do texto em cima dela */
  cor: string
  corTexto: string
  fundo: string
  /** onde a pessoa entra depois de pagar */
  entrar: string
  /** rótulo do botão da tela "Pagamento aprovado" */
  abrir: string
}

export const PRODUTO: Record<ProdutoCompra, InfoProduto> = {
  tarefix: {
    nome: 'Tarefix',
    centavos: 4700,
    rotulo: 'R$ 47',
    descricao: 'Tarefix · tarefas da equipe (1 ano)',
    resumo: 'por ano, sem mensalidade',
    cor: '#6E56FF',
    corTexto: '#FFFFFF',
    fundo: '#110D26',
    entrar: '/tarefix/entrar',
    abrir: 'Entrar no Tarefix',
  },
  barbermeta: {
    nome: 'BarberMeta',
    centavos: 9700,
    rotulo: 'R$ 97',
    descricao: 'BarberMeta · 1 ano de acesso completo',
    resumo: '1 ano de acesso, pagamento único',
    cor: '#F4B942',
    corTexto: '#101828',
    fundo: '#07111F',
    entrar: '/login',
    abrir: 'Entrar no BarberMeta',
  },
  plus: {
    nome: 'BarberMeta Plus',
    centavos: 2900,
    rotulo: 'R$ 29',
    descricao: 'BarberMeta Plus · Financeiro + Feedback Premiado',
    resumo: 'Financeiro + Feedback Premiado, pagamento único',
    cor: '#D4A85A',
    corTexto: '#101828',
    fundo: '#07111F',
    entrar: '/dashboard/financeiro',
    abrir: 'Abrir o Financeiro',
  },
  // o preço de verdade depende dos apps (R$ 47 um app, R$ 67 o combo, por ano):
  // calculado no servidor em lib/compra/unidade
  unidade: {
    nome: 'Unidade extra',
    centavos: 4700,
    rotulo: 'R$ 47',
    descricao: 'Tarefix · unidade extra (1 ano)',
    resumo: 'por ano',
    cor: '#6E56FF',
    corTexto: '#FFFFFF',
    fundo: '#110D26',
    entrar: '/tarefix/painel/unidades',
    abrir: 'Abrir minhas unidades',
  },
  // o preço de verdade é o dos apps escolhidos (lib/compra/combo), calculado no servidor
  combo: {
    nome: 'Apps',
    centavos: 4700,
    rotulo: 'R$ 47',
    descricao: 'Apps da barbearia',
    resumo: 'para a sua conta',
    cor: '#F4B942',
    corTexto: '#101828',
    fundo: '#07111F',
    entrar: '/dashboard',
    abrir: 'Abrir os apps',
  },
  // mais uma barbearia no mesmo login do BarberMeta (lib/compra/unidadeBM)
  'unidade-bm': {
    nome: 'Unidade do BarberMeta',
    centavos: PRECO_UNIDADE_BM,
    rotulo: 'R$ 67',
    descricao: 'BarberMeta · unidade extra (1 ano)',
    resumo: 'por ano, no mesmo login',
    cor: '#F4B942',
    corTexto: '#101828',
    fundo: '#07111F',
    entrar: '/unidades',
    abrir: 'Abrir minhas unidades',
  },
}

/** Produtos do Tarefix (marca e assinatura "tarefix" na tela e no e-mail). */
export const ehDoTarefix = (p: ProdutoCompra) => p === 'tarefix' || p === 'unidade'

export type MarcaCompra = 'tarefix' | 'extrafix' | 'barbermeta'

/**
 * De qual marca é a compra (a unidade só com Extrafix é do Extrafix; o combo
 * de um app só é desse app: `marcaUnidade` diz qual).
 */
export function marcaDaCompra(produto: ProdutoCompra, marcaUnidade?: AppUnidade | null): MarcaCompra {
  if (produto === 'unidade') return marcaUnidade === 'extrafix' ? 'extrafix' : 'tarefix'
  if (produto === 'combo') return marcaUnidade ?? 'barbermeta'
  return produto === 'tarefix' ? 'tarefix' : 'barbermeta'
}

/** Cores e textos da compra (a unidade do Extrafix e o combo de um app só saem com as cores do app). */
export function infoDaCompra(produto: ProdutoCompra, marcaUnidade?: AppUnidade | null): InfoProduto {
  const p = PRODUTO[produto]
  if (produto === 'combo' && marcaUnidade) {
    const i = ITEM[marcaUnidade]
    const fundo = marcaUnidade === 'extrafix' ? '#0B0B0C' : '#110D26'
    return { ...p, nome: i.nome, cor: i.cor, corTexto: i.corTexto, fundo, entrar: marcaUnidade === 'extrafix' ? '/tarefix/painel/vendas' : '/tarefix/painel', abrir: `Abrir o ${i.nome}` }
  }
  if (produto !== 'unidade' || marcaUnidade !== 'extrafix') return p
  return { ...p, descricao: 'Extrafix · unidade extra (1 ano)', cor: '#39FF14', corTexto: '#0B0B0C', fundo: '#0B0B0C' }
}

export function ehProdutoCompra(v: unknown): v is ProdutoCompra {
  return typeof v === 'string' && (PRODUTOS_COMPRA as string[]).includes(v)
}

/** "R$ 47,00" */
export function reaisCompletos(centavos: number): string {
  return `R$ ${(centavos / 100).toFixed(2).replace('.', ',')}`
}

export type DadosPedidoCompra = {
  nome?: string
  /** barbearia ou negócio */
  empresa?: string
  whatsapp?: string
  email?: string
  /** ?o= da página (de onde a pessoa veio) */
  origem?: string
  /** nome de quem fez o Pix, se foi outro (Pix de reserva) */
  payer?: string
  /** campo-isca para robôs */
  site?: string
  /** unidade extra: o nome da unidade nova */
  unidade?: string
  /** unidade extra: copiar funções e catálogo */
  copiar?: boolean
  /** unidade extra: o que comprar (padrão: unidade nova) */
  tipo?: 'nova' | 'renovar' | 'app'
  /** unidade nova: os apps (Tarefix, Extrafix ou os dois) */
  apps?: string[]
  /** renovar: as unidades (ids) */
  renovar?: string[]
  /** adicionar app: a unidade e o app */
  unidadeId?: string
  app?: string
  /** Tarefix: renovação pela conta logada (o WhatsApp é opcional) */
  renovacao?: boolean
  /** unidade nova em oferta: o app que falta na conta (entra na principal também) */
  oferta?: string
  /** unidade extra: de qual barbearia do dono copiar (a aberta na hora da compra) */
  copiarDe?: string | null
  /** combo: os apps (barbermeta, tarefix, extrafix, brindoleta) */
  itens?: string[]
}

const UUID_PEDIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O que o pedido da unidade extra guarda (vendas.detalhes). */
/** Unidade nova (sem `tipo` = pedido antigo, também nova; sem `apps` = todos os apps, sem vencer). */
export type DetalhesUnidadeNova = {
  tipo?: 'nova'
  unidade: string
  copiar: boolean
  copiar_de: string | null
  apps?: AppUnidade[]
  ate?: string
  empresa_id?: string
  /** oferta: o app que falta na conta entra na principal junto com a unidade (com os dois apps) */
  oferta?: AppUnidade
  /** oferta: o app já foi ligado na principal (não liga de novo) */
  oferta_feita?: boolean
}
/** Renovação de 1 ano de uma ou mais unidades (o valor é a soma). */
export type DetalhesRenovacao = { tipo: 'renovar'; ids: string[]; itens?: { id: string; nome: string; apps: AppUnidade[]; centavos: number; ate?: string }[]; feito?: boolean }
/** Mais um app numa unidade comprada (paga a diferença até o combo). */
export type DetalhesApp = { tipo: 'app'; id: string; app: AppUnidade; nome?: string; apps?: AppUnidade[] }
export type DetalhesUnidade = DetalhesUnidadeNova | DetalhesRenovacao | DetalhesApp

/** Os apps de que trata o pedido da unidade (para a marca e os textos). */
export function appsDoPedido(d: DetalhesUnidade | null | undefined): AppUnidade[] {
  if (!d) return ['tarefix']
  if (d.tipo === 'renovar') return limparApps((d.itens ?? []).flatMap((i) => i.apps))
  if (d.tipo === 'app') return limparApps(d.apps ?? [d.app])
  return d.apps ? limparApps(d.apps) : ['tarefix', 'extrafix']
}

export type PedidoLimpo = {
  nome: string
  empresa: string
  whatsapp: string
  email: string
  origem: string | null
  payer: string | null
  detalhes?: DetalhesUnidade | DetalhesCombo | DetalhesUnidadeBM
  /** valor calculado no servidor (unidade extra e combo); sem ele, o preço do produto */
  centavos?: number
  /** texto do item no checkout (unidade extra) */
  descricao?: string
}

/** WhatsApp só com dígitos (10 a 13, com ou sem o 55). */
export function digitosZap(v: string | null | undefined): string | null {
  const d = (v ?? '').replace(/\D/g, '')
  return d.length >= 10 && d.length <= 13 ? d : null
}

export function limparOrigemCompra(v: string | null | undefined): string | null {
  const o = (v ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40)
  return o || null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Confere o formulário. Com a conta logada, o e-mail é o da conta (o
 * navegador não escolhe para quem vai o acesso). O Plus é sempre da conta
 * logada, e nele o WhatsApp é opcional.
 */
export function validarPedidoCompra(
  produto: ProdutoCompra,
  d: DadosPedidoCompra,
  conta: { email: string; nome?: string | null; empresa?: string | null; whatsapp?: string | null; clienteBarbermeta?: boolean } | null
): { ok: true; dados: PedidoLimpo } | { ok: false; erro: string } {
  const limpa = (v: string | null | undefined, max = 80) => (v ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
  if (produto === 'unidade') {
    // a unidade entra na conta logada (o dono que já usa o Tarefix ou o Extrafix);
    // aqui só a forma do pedido: o preço e as regras da conta ficam em lib/compra/unidade
    if (!conta) return { ok: false, erro: 'Entre na sua conta para adicionar uma unidade.' }
    const email = conta.email.trim().toLowerCase()
    const base = {
      nome: limpa(d.nome) || limpa(conta.nome) || email.split('@')[0],
      whatsapp: digitosZap(d.whatsapp) ?? digitosZap(conta.whatsapp) ?? '',
      email,
      origem: limparOrigemCompra(d.origem),
      payer: limpa(d.payer, 120) || null,
    }
    const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null)
    const tipo = d.tipo ?? 'nova'
    if (tipo === 'renovar') {
      const ids = (Array.isArray(d.renovar) ? d.renovar : []).map(uuid).filter((x, i, todos): x is string => Boolean(x) && todos.indexOf(x) === i).slice(0, LIMITE_UNIDADES)
      if (!ids.length) return { ok: false, erro: 'Escolha as unidades para renovar.' }
      return { ok: true, dados: { ...base, empresa: 'Renovação das unidades', detalhes: { tipo: 'renovar', ids } } }
    }
    if (tipo === 'app') {
      const id = uuid(d.unidadeId)
      const app = limparApps([d.app])[0]
      if (!id || !app) return { ok: false, erro: 'Escolha a unidade e o app.' }
      return { ok: true, dados: { ...base, empresa: 'Unidade', detalhes: { tipo: 'app', id, app } } }
    }
    const n = validarNomeUnidade(d.unidade)
    if (!n.ok) return n
    const oferta = limparApps([d.oferta])[0]
    // oferta: a unidade vem sempre com os dois apps
    const apps = oferta ? limparApps(['tarefix', 'extrafix']) : limparApps(d.apps)
    if (!apps.length) return { ok: false, erro: 'Escolha o app da unidade: Tarefix, Extrafix ou os dois.' }
    return {
      ok: true,
      dados: { ...base, empresa: n.nome, detalhes: { tipo: 'nova', unidade: n.nome, copiar: d.copiar !== false, copiar_de: uuid(d.copiarDe), apps, ...(oferta ? { oferta } : {}) } },
    }
  }
  if (produto === 'unidade-bm') {
    // mais uma barbearia no login do BarberMeta; a conta e o limite ficam em lib/compra/unidadeBM
    if (!conta) return { ok: false, erro: 'Entre na sua conta do BarberMeta para adicionar uma unidade.' }
    const email = conta.email.trim().toLowerCase()
    const base = {
      nome: limpa(d.nome) || limpa(conta.nome) || email.split('@')[0],
      whatsapp: digitosZap(d.whatsapp) ?? digitosZap(conta.whatsapp) ?? '',
      email,
      origem: limparOrigemCompra(d.origem),
      payer: limpa(d.payer, 120) || null,
    }
    if (d.tipo === 'renovar') {
      const id = typeof d.unidadeId === 'string' && UUID_PEDIDO.test(d.unidadeId) ? d.unidadeId.toLowerCase() : null
      if (!id) return { ok: false, erro: 'Escolha a unidade para renovar.' }
      return { ok: true, dados: { ...base, empresa: 'Renovação de unidade', detalhes: { tipo: 'unidade-bm', acao: 'renovar', nome: '', barbearia_id: id } } }
    }
    const n = validarNomeUnidade(d.unidade)
    if (!n.ok) return n
    return { ok: true, dados: { ...base, empresa: n.nome, detalhes: { tipo: 'unidade-bm', acao: 'nova', nome: n.nome } } }
  }
  if (produto === 'combo') {
    // o combo entra na conta logada; o preço e o que a conta pode comprar ficam em lib/compra/comboServidor
    if (!conta) return { ok: false, erro: 'Entre na sua conta para adicionar os apps.' }
    const itens = limparItens(d.itens)
    if (!itens.length) return { ok: false, erro: 'Escolha pelo menos um app.' }
    const email = conta.email.trim().toLowerCase()
    return {
      ok: true,
      dados: {
        nome: limpa(d.nome) || limpa(conta.nome) || email.split('@')[0],
        empresa: limpa(d.empresa) || limpa(conta.empresa) || 'Minha barbearia',
        whatsapp: digitosZap(d.whatsapp) ?? digitosZap(conta.whatsapp) ?? '',
        email,
        origem: limparOrigemCompra(d.origem),
        payer: limpa(d.payer, 120) || null,
        detalhes: { tipo: 'combo', itens },
      },
    }
  }
  if (produto === 'plus') {
    if (!conta) return { ok: false, erro: 'Entre na sua conta do BarberMeta para desbloquear o Plus.' }
    if (conta.clienteBarbermeta === false) return { ok: false, erro: 'O Plus é um complemento do BarberMeta: primeiro ative o BarberMeta na sua conta.' }
    const email = conta.email.trim().toLowerCase()
    return {
      ok: true,
      dados: {
        nome: limpa(d.nome) || limpa(conta.nome) || email.split('@')[0],
        empresa: limpa(d.empresa) || limpa(conta.empresa) || 'Barbearia',
        whatsapp: digitosZap(d.whatsapp) ?? digitosZap(conta.whatsapp) ?? '',
        email,
        origem: limparOrigemCompra(d.origem),
        payer: limpa(d.payer, 120) || null,
      },
    }
  }
  // renovação do Tarefix pela conta logada: os dados que faltarem vêm da conta
  const renova = produto === 'tarefix' && d.renovacao === true && Boolean(conta)
  const nome = limpa(d.nome) || (renova ? limpa(conta?.nome) || (conta?.email ?? '').split('@')[0] : '')
  const empresa = limpa(d.empresa) || (renova ? limpa(conta?.empresa) || 'Minha barbearia' : '')
  const email = (conta?.email ?? d.email ?? '').trim().toLowerCase().slice(0, 160)
  const whatsapp = digitosZap(d.whatsapp) ?? (renova ? digitosZap(conta?.whatsapp) ?? '' : null)
  if (nome.length < 2) return { ok: false, erro: 'Qual o seu nome?' }
  if (empresa.length < 2) return { ok: false, erro: produto === 'barbermeta' ? 'Qual o nome da barbearia?' : 'Qual o nome da empresa ou negócio?' }
  if (whatsapp === null) return { ok: false, erro: 'Coloque um WhatsApp válido, com DDD.' }
  if (!EMAIL.test(email)) return { ok: false, erro: 'Esse e-mail não parece certo. Ele vai ser o seu login.' }
  return { ok: true, dados: { nome, empresa, whatsapp, email, origem: limparOrigemCompra(d.origem), payer: limpa(d.payer, 120) || null } }
}

/** "jo***@gmail.com" */
export function esconderEmail(email: string): string {
  const [u, dominio] = String(email ?? '').split('@')
  if (!dominio) return ''
  return `${u.slice(0, Math.min(2, u.length))}***@${dominio}`
}

/** "05/12/2027" (fuso de São Paulo) */
export function dataCurta(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}
