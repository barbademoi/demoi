import QRCode from 'qrcode'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { conferirPagamentoInfinitePay, criarLinkInfinitePay, rotuloMetodo, UUID } from '@/lib/tarefix/infinitepay'
import { decifrarAcesso } from '@/lib/tarefix/extrafixCifra'
import { pixCopiaECola } from '@/lib/tarefixModulo/pixCopiaECola'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import { dataDaUnidade, limparApps, marcaDosApps, type AppUnidade } from '@/lib/tarefix/unidades'
import { renovarTarefix } from '@/lib/tarefix/extrafix'
import { PRODUTO, PRODUTOS_COMPRA, appsDoPedido, ehProdutoCompra, esconderEmail, marcaDaCompra, reaisCompletos, validarPedidoCompra, type DadosPedidoCompra, type DetalhesUnidade, type MarcaCompra, type PedidoLimpo, type ProdutoCompra } from './produtos'
import { prepararUnidade } from './unidade'
import { prepararCombo } from './comboServidor'
import { prepararUnidadeBM } from './unidadeBM'
import { ehDetalhesUnidadeBM } from '@/lib/unidadesBM/regras'
import { ehDetalhesCombo, limparItens, marcaDoCombo, nomeDoCombo, type ItemCombo } from './combo'
import { liberarPedidoPago, URL_ADMIN_VENDAS } from './liberar'
import { avisarVendaNoCelular } from '@/lib/centralVendas/dados'
import { enviarEventoDaVenda } from '@/lib/meta/capi'
import { campoLink } from '@/lib/centralVendas/visita'
import { compraParaPixel, type CompraPixel } from '@/lib/meta/eventos'
import { nomeDoProdutoCheckout } from '@/lib/centralVendas/regras'

/**
 * CHECKOUT PRÓPRIO · pedido e pagamento (Tarefix, BarberMeta, Plus e a
 * unidade extra do Tarefix).
 * 1. "Ir para o pagamento": o pedido nasce pendente (ou o pendente do mesmo
 *    e-mail é reaproveitado) e a InfinitePay cria o link (order_nsu = id).
 * 2. Pagou: o webhook e a volta para /comprar/obrigado conferem na
 *    InfinitePay e liberam sozinhos (lib/compra/liberar).
 * Sem InfinitePay (ou fora do ar): Pix de reserva + "Já fiz o Pix", e o admin
 * aprova no painel. Só o servidor usa este módulo.
 */

type Buscar = (url: string, init: RequestInit) => Promise<Response>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

/** Quem está logado (o acesso vai para esta conta). */
export type ContaCompra = {
  id: string
  email: string
  nome?: string | null
  empresa?: string | null
  whatsapp?: string | null
  /** public.usuarios.tipo_acesso (null = não é cliente do BarberMeta) */
  tipoAcesso?: string | null
  clienteBarbermeta?: boolean
}

/** Dados da conta logada para o checkout (BarberMeta e Tarefix/Extrafix usam o mesmo login). */
export async function contaParaCompra(user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> } | null): Promise<ContaCompra | null> {
  if (!user?.email) return null
  const meta = user.user_metadata ?? {}
  const nomeMeta = [meta.nome, meta.full_name, meta.name].find((v): v is string => typeof v === 'string' && v.trim().length > 0) ?? null
  const conta: ContaCompra = { id: user.id, email: user.email.toLowerCase(), nome: nomeMeta }
  try {
    const sb = createAdminClient() as Db
    const { data: u } = await sb.from('usuarios').select('tipo_acesso, whatsapp, barbearias(nome)').eq('id', user.id).maybeSingle()
    if (u) {
      conta.clienteBarbermeta = true
      conta.tipoAcesso = (u.tipo_acesso as string | null) ?? null
      conta.whatsapp = (u.whatsapp as string | null) ?? null
      conta.empresa = (u.barbearias?.nome as string | undefined) ?? null
    } else {
      const { data: dono } = await createTarefixAdmin().from('donos').select('nome, empresas(nome)').eq('id', user.id).maybeSingle()
      if (dono) {
        conta.nome = conta.nome ?? ((dono.nome as string | null) || null)
        const emp = dono.empresas as unknown as { nome?: string } | null
        conta.empresa = emp?.nome ?? null
      }
    }
  } catch {
    // sem os extras: o formulário pede
  }
  return conta
}

/** A conta já tem o produto? (devolve o recado, para não pagar duas vezes) */
export async function jaTemProduto(produto: ProdutoCompra, email: string, conta: ContaCompra | null): Promise<string | null> {
  if (produto === 'unidade' || produto === 'combo' || produto === 'unidade-bm') return null // conferidos em prepararPedido
  try {
    if (produto === 'barbermeta') {
      let tipo = conta?.tipoAcesso ?? null
      if (!conta) {
        const { data } = await (createAdminClient() as Db).from('usuarios').select('tipo_acesso').eq('email', email).maybeSingle()
        tipo = (data?.tipo_acesso as string | null) ?? null
      }
      return tipo === 'vitalicio' ? 'Essa conta do BarberMeta é vitalícia: não precisa comprar de novo. É só entrar.' : null
    }
    if (produto === 'plus') {
      const sb = createAdminClient() as Db
      const [fin, fb] = await Promise.all([
        sb.from('financeiro_grants').select('active').eq('email', email).maybeSingle(),
        sb.from('feedback_grants').select('active').eq('email', email).maybeSingle(),
      ])
      return fin.data?.active === true && fb.data?.active === true ? 'Sua conta já tem o Plus: o Financeiro e o Feedback Premiado estão liberados.' : null
    }
    // Tarefix (anual): o e-mail já é dono com as tarefas ligadas; perto de vencer (ou vencido), renova
    const db = createTarefixAdmin()
    const { data: dono } = await db.from('donos').select('empresa_id').eq('email', email).maybeSingle()
    if (!dono) return null
    const { data: emp } = await db.from('empresas').select('ativo, tarefix, tarefix_ate').eq('id', dono.empresa_id).maybeSingle()
    if (!(emp?.ativo === true && emp?.tarefix === true) || renovarTarefix(emp)) return null
    return emp.tarefix_ate
      ? `Seu Tarefix vale até ${dataDaUnidade(emp.tarefix_ate as string)}. A renovação abre 30 dias antes de vencer.`
      : 'Esse e-mail já tem o Tarefix. É só entrar com ele.'
  } catch {
    return null
  }
}

/**
 * Pedido pendente do mesmo e-mail (reaproveita) ou um novo. Quem já pagou
 * (pago e ainda pendente, ou liberado nos últimos 30 dias) não paga de novo.
 * A unidade extra pode ser comprada várias vezes: a liberada não conta.
 */
/**
 * Pedido validado e conferido na conta: a unidade extra ganha o valor e os
 * detalhes (lib/compra/unidade); os outros produtos, a conferência de "já tem".
 */
async function prepararPedido(produto: ProdutoCompra, d: DadosPedidoCompra, conta: ContaCompra | null): Promise<{ ok: true; dados: PedidoLimpo; valor: number } | { ok: false; erro: string }> {
  const v = validarPedidoCompra(produto, d, conta)
  if (!v.ok) return v
  if (produto === 'unidade') {
    const u = await prepararUnidade(v.dados, conta)
    if (!u.ok) return u
    return { ok: true, dados: u.dados, valor: u.dados.centavos ?? PRODUTO.unidade.centavos }
  }
  if (produto === 'combo') {
    const c = await prepararCombo(v.dados, conta)
    if (!c.ok) return c
    return { ok: true, dados: c.dados, valor: c.dados.centavos ?? PRODUTO.combo.centavos }
  }
  if (produto === 'unidade-bm') {
    const u = await prepararUnidadeBM(v.dados, conta)
    if (!u.ok) return u
    return { ok: true, dados: u.dados, valor: u.dados.centavos ?? PRODUTO['unidade-bm'].centavos }
  }
  const bloqueio = await jaTemProduto(produto, v.dados.email, conta)
  if (bloqueio) return { ok: false, erro: bloqueio }
  return { ok: true, dados: v.dados, valor: PRODUTO[produto].centavos }
}

async function pedidoPendente(
  produto: ProdutoCompra,
  dados: PedidoLimpo,
  userId: string | null,
  forma: 'checkout' | 'pix',
  agora: Date,
  podeCadastrar: () => Promise<boolean>
): Promise<{ ok: true; id: string; jaPago: boolean } | { ok: false; erro: string }> {
  const db = createTarefixAdmin()
  const { data: ultimas } = await db
    .from('vendas')
    .select('id, status, pago_em, criado_em')
    .in('status', ['pendente', 'liberada'])
    .eq('email', dados.email)
    .eq('produto', produto)
    .order('criado_em', { ascending: false })
    .limit(5)
  const lista = (ultimas ?? []) as { id: string; status: string; pago_em: string | null; criado_em: string }[]
  const trintaDias = new Date(agora.getTime() - 30 * 24 * 3600_000).toISOString()
  // a unidade e o combo podem ser comprados várias vezes (cada pedido é outro)
  const varias = produto === 'unidade' || produto === 'combo' || produto === 'unidade-bm'
  const paga = lista.find((x) => x.pago_em && (x.status === 'pendente' || (!varias && x.pago_em >= trintaDias)))
  if (paga) return { ok: true, id: paga.id, jaPago: true }
  const campos = {
    nome: dados.nome,
    email: dados.email,
    whatsapp: dados.whatsapp,
    empresa: dados.empresa,
    valor_centavos: dados.centavos ?? PRODUTO[produto].centavos,
    comprado_em: agora.toISOString(),
    origem: dados.origem,
    forma_pagamento: forma,
    payer_name: dados.payer,
    user_id: userId,
    simulado: false,
    // só a unidade e o combo gravam os detalhes (os outros produtos seguem sem a coluna)
    ...(varias && dados.detalhes ? { detalhes: dados.detalhes } : {}),
    // o link curto (aba Links do Demôi Fire) que trouxe a pessoa
    ...campoLink(),
  }
  // combo: só reaproveita o pedido aberto do mesmo combo (outro combo é outro pedido)
  const aberta = lista.find((x) => x.status === 'pendente' && !x.pago_em)
  if (aberta) {
    const { error } = await db.from('vendas').update(campos).eq('id', aberta.id)
    if (error) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
    return { ok: true, id: aberta.id, jaPago: false }
  }
  if (!(await podeCadastrar())) return { ok: false, erro: 'Muitos pedidos seguidos daqui. Tente de novo mais tarde.' }
  const { data: nova, error } = await db
    .from('vendas')
    .insert({ ...campos, status: 'pendente', produto })
    .select('id')
    .single()
  if (error || !nova) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
  return { ok: true, id: nova.id as string, jaPago: false }
}

export type RespostaCheckoutCompra =
  /** id: o pedido novo (para o evento da Meta); sem id quando já estava pago */
  | { ok: true; url: string; id?: string }
  /** sem checkout (sem InfiniteTag ou a InfinitePay falhou): a página usa o Pix */
  | { ok: false; semCheckout: true; erro?: string }
  | { ok: false; erro: string }

/** "Ir para o pagamento": registra o pedido e devolve o link do checkout. */
export async function abrirCheckoutCompra(
  produto: ProdutoCompra,
  d: DadosPedidoCompra,
  conta: ContaCompra | null,
  origem: string,
  podeCadastrar: () => Promise<boolean>,
  agora = new Date(),
  buscar: Buscar = fetch
): Promise<RespostaCheckoutCompra> {
  if (d.site) return { ok: false, erro: 'Não deu certo. Tente de novo.' } // campo-isca
  const v = await prepararPedido(produto, d, conta)
  if (!v.ok) return v
  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { ok: false, semCheckout: true }

  const p = await pedidoPendente(produto, v.dados, conta?.id ?? null, 'checkout', agora, podeCadastrar)
  if (!p.ok) return p
  if (p.jaPago) return { ok: true, url: `${origem}/comprar/obrigado?pedido=${p.id}` }

  const link = await criarLinkInfinitePay(
    {
      handle: cfg.infinitepay,
      orderNsu: p.id,
      valorCentavos: v.valor,
      descricao: v.dados.descricao ?? PRODUTO[produto].descricao,
      cliente: { nome: v.dados.nome, email: v.dados.email, whatsapp: v.dados.whatsapp },
      redirectUrl: `${origem}/comprar/obrigado`,
      webhookUrl: `${origem}/api/comprar/infinitepay`,
    },
    buscar
  )
  if (!link.ok) {
    console.error('[compra/checkout]', link.erro)
    await avisarAdminTarefix(`Checkout com problema (${PRODUTO[produto].nome}): ${link.erro}`, {
      titulo: '⚠️ Checkout com problema',
      corpo: `${link.erro.slice(0, 140)} · Enquanto isso, a página mostra o Pix.`,
      url: URL_ADMIN_VENDAS,
      tag: 'compra-checkout-erro',
    })
    return { ok: false, semCheckout: true, erro: link.erro }
  }
  await createTarefixAdmin().from('vendas').update({ checkout_url: link.url }).eq('id', p.id)
  return { ok: true, url: link.url, id: p.id }
}

type PixCompra = { ok: true; valor: number; rotulo: string; copiaECola: string; qr: string; recebedor: string } | { ok: false; erro: string }

/** Pix de reserva do pedido (a unidade extra e o combo têm o valor calculado pelos apps). */
export async function pixDoPedido(produto: ProdutoCompra, d: DadosPedidoCompra, conta: ContaCompra | null): Promise<PixCompra> {
  if (produto !== 'unidade' && produto !== 'combo' && produto !== 'unidade-bm') return pixDaCompra(produto)
  const v = await prepararPedido(produto, d, conta)
  if (!v.ok) return v
  return pixDaCompra(produto, v.valor)
}

/** Pix de reserva com o valor certo (quando o checkout não abre). Não grava nada. */
export async function pixDaCompra(produto: ProdutoCompra, valorCentavos?: number): Promise<PixCompra> {
  const cfg = await lerConfigExtrafix()
  if (!cfg.pix.chave) return { ok: false, erro: 'O pagamento está indisponível agora. Me chama no WhatsApp que eu resolvo.' }
  const valor = valorCentavos ?? PRODUTO[produto].centavos
  const copiaECola = pixCopiaECola({ chave: cfg.pix.chave, nome: cfg.pix.nome || 'BARBERMETA', cidade: cfg.pix.cidade, valorCentavos: valor, txid: produto.toUpperCase() })
  const qr = await QRCode.toDataURL(copiaECola, { margin: 1, width: 420, errorCorrectionLevel: 'M' })
  return { ok: true, valor, rotulo: reaisCompletos(valor), copiaECola, qr, recebedor: cfg.pix.nome }
}

/** "Já fiz o Pix": o pedido fica pendente e o admin confere e libera no painel. */
export async function registrarPixCompra(
  produto: ProdutoCompra,
  d: DadosPedidoCompra,
  conta: ContaCompra | null,
  podeCadastrar: () => Promise<boolean>,
  agora = new Date()
): Promise<{ ok: true } | { ok: false; erro: string }> {
  if (d.site) return { ok: true } // campo-isca: robô "consegue", nada é gravado
  const v = await prepararPedido(produto, d, conta)
  if (!v.ok) return v
  const p = await pedidoPendente(produto, v.dados, conta?.id ?? null, 'pix', agora, podeCadastrar)
  if (!p.ok) return p
  if (p.jaPago) return { ok: true }
  const nome = produto === 'combo' && ehDetalhesCombo(v.dados.detalhes) ? `Combo ${nomeDoCombo(v.dados.detalhes.itens)}` : PRODUTO[produto].nome
  const rotulo = reaisCompletos(v.valor)
  await avisarAdminTarefix(`Pix avisado (${nome}): ${v.dados.empresa} · ${rotulo}. Confira no banco e libere no painel.`, {
    titulo: `Pix avisado: ${nome}`,
    corpo: `${v.dados.empresa} · ${rotulo}. Confira no banco e libere no painel.`,
    url: URL_ADMIN_VENDAS,
    tag: `compra-pix:${v.dados.email}`,
  })
  return { ok: true }
}

// ── Pagamento conferido ─────────────────────────────────────────────────────

export type EstadoPagamentoCompra = 'pago' | 'nao-pago' | 'desconhecido' | 'erro'

export type PedidoCompra = {
  id: string
  produto: ProdutoCompra
  status: string
  checkoutUrl: string | null
  metodo: string | null
  /** e-mail do comprador mascarado (jo***@gmail.com) */
  emailMascarado: string
  emailEnviado: boolean
  /** login (só para quem voltou do checkout com os dados da transação, até 48h depois) */
  acesso: { email: string; senha: string | null } | null
  /** pago há menos de 3 min (a liberação pode estar acontecendo agora) */
  pagoAgora: boolean
  /** recibo da InfinitePay */
  comprovante: string | null
  /** unidade extra: o que foi comprado e, depois de liberada, o id (para abrir) */
  unidade: { tipo: 'nova' | 'renovar' | 'app'; nome: string; id: string | null; apps: AppUnidade[]; ate: string | null; app?: AppUnidade; oferta?: AppUnidade } | null
  /** Tarefix (anual): até quando vale e se foi renovação (depois de liberado) */
  tarefix?: { ate: string; renovou: boolean } | null
  /** combo: os apps, os já liberados e as validades */
  combo?: { itens: ItemCombo[]; feitos: ItemCombo[]; ate: Partial<Record<ItemCombo, string | null>> } | null
  /** unidade do BarberMeta: nova ou renovação, e depois de liberada o id e a validade */
  unidadeBM?: { acao: 'nova' | 'renovar'; nome: string; id: string | null; ate: string | null; feito: boolean } | null
  /** de qual marca é a tela (a unidade só com Extrafix é do Extrafix) */
  marca: MarcaCompra
  /** valor do pedido */
  centavos: number
  /** Purchase do Pixel no obrigado (só compra paga há menos de 48h) */
  pixel: CompraPixel | null
}

const CAMPOS = 'id, produto, email, empresa, valor_centavos, pago_centavos, status, pago_em, pago_metodo, pago_parcelas, checkout_url, transacao_nsu, fatura_slug, acesso_cifrado, email_acesso_em, comprovante_url'
type Linha = Record<string, unknown>

function montarPedido(v: Linha, revelar: { transactionNsu: string; slug: string } | null, agora: Date): PedidoCompra {
  const pagoEm = v.pago_em ? new Date(v.pago_em as string).getTime() : null
  const confere = Boolean(revelar && v.transacao_nsu && v.transacao_nsu === revelar.transactionNsu && v.fatura_slug === revelar.slug)
  const dentroDoPrazo = pagoEm !== null && agora.getTime() - pagoEm < 48 * 3600_000
  return {
    id: v.id as string,
    produto: v.produto as ProdutoCompra,
    status: String(v.status ?? 'pendente'),
    checkoutUrl: (v.checkout_url as string | null) ?? null,
    metodo: v.pago_metodo ? rotuloMetodo(v.pago_metodo as string, (v.pago_parcelas as number | null) ?? null) : null,
    emailMascarado: esconderEmail(String(v.email ?? '')),
    emailEnviado: Boolean(v.email_acesso_em),
    acesso: v.status === 'liberada' && confere && dentroDoPrazo ? decifrarAcesso(v.acesso_cifrado as string | null) : null,
    pagoAgora: pagoEm !== null && agora.getTime() - pagoEm < 3 * 60_000,
    comprovante: typeof v.comprovante_url === 'string' && /^https:\/\//.test(v.comprovante_url) ? v.comprovante_url : null,
    unidade: v.produto === 'unidade' ? unidadeDoPedido(v) : null,
    tarefix: v.produto === 'tarefix' ? tarefixDoPedido(v) : null,
    combo: v.produto === 'combo' ? comboDoPedido(v) : null,
    unidadeBM: v.produto === 'unidade-bm' ? unidadeBMDoPedido(v) : null,
    marca: marcaDoPedido(v),
    centavos: Number(v.valor_centavos ?? 0),
    pixel: compraParaPixel({ ...v, produto: String(v.produto), pago_em: (v.pago_em as string | null) ?? null, valor_centavos: (v.valor_centavos as number | null) ?? null, pago_centavos: (v.pago_centavos as number | null) ?? null }, agora),
  }
}

/** De qual marca é a tela (unidade só com Extrafix e combo de um app só saem com as cores do app). */
function marcaDoPedido(v: Linha): MarcaCompra {
  const produto = v.produto as ProdutoCompra
  if (produto === 'unidade') return marcaDaCompra(produto, marcaDosApps(appsDoPedido((v.detalhes ?? null) as DetalhesUnidade | null)))
  if (produto === 'combo') return ehDetalhesCombo(v.detalhes) ? marcaDoCombo(v.detalhes.itens) : 'barbermeta'
  return marcaDaCompra(produto)
}

/** Combo: os apps, o que já foi liberado e as validades (lib/compra/liberar). */
function comboDoPedido(v: Linha): PedidoCompra['combo'] {
  const d = v.detalhes
  if (!ehDetalhesCombo(d)) return null
  return { itens: limparItens(d.itens), feitos: limparItens(d.feitos), ate: d.ate ?? {} }
}

/** Unidade do BarberMeta: o que foi pedido e o que a liberação gravou (lib/compra/unidadeBM). */
function unidadeBMDoPedido(v: Linha): PedidoCompra['unidadeBM'] {
  const d = v.detalhes
  if (!ehDetalhesUnidadeBM(d)) return null
  const ate = typeof d.ate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.ate) ? d.ate : null
  return { acao: d.acao === 'renovar' ? 'renovar' : 'nova', nome: String(d.nome || v.empresa || 'Unidade'), id: idOk(d.barbearia_id), ate, feito: d.feito === true }
}

const idOk = (id: unknown) => (typeof id === 'string' && UUID.test(id) ? id : null)

/** Tarefix liberado: a validade gravada na venda (lib/compra/liberar). */
function tarefixDoPedido(v: Linha): PedidoCompra['tarefix'] {
  const d = (v.detalhes ?? null) as { tarefix_ate?: unknown; renovou?: unknown } | null
  const ate = typeof d?.tarefix_ate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.tarefix_ate) ? d.tarefix_ate : null
  return ate ? { ate, renovou: d?.renovou === true } : null
}

function unidadeDoPedido(v: Linha): NonNullable<PedidoCompra['unidade']> {
  const d = (v.detalhes ?? null) as DetalhesUnidade | null
  const apps = appsDoPedido(d)
  if (d?.tipo === 'renovar') {
    const itens = d.itens ?? []
    return { tipo: 'renovar', nome: String(v.empresa || 'suas unidades'), id: itens.length === 1 ? idOk(itens[0].id) : null, apps, ate: itens.map((i) => i.ate ?? '').sort()[0] || null }
  }
  if (d?.tipo === 'app') return { tipo: 'app', nome: d.nome ?? String(v.empresa || 'Unidade'), id: idOk(d.id), apps, ate: null, app: d.app }
  return { tipo: 'nova', nome: String(d?.unidade || v.empresa || 'Nova unidade'), id: idOk(d?.empresa_id), apps: d?.apps ? limparApps(d.apps) : apps, ate: d?.ate ?? null, ...(d?.oferta ? { oferta: d.oferta } : {}) }
}

async function lerPedido(id: string): Promise<Linha | null> {
  const db = createTarefixAdmin()
  const com = await db.from('vendas').select(`${CAMPOS}, detalhes`).eq('id', id).in('produto', PRODUTOS_COMPRA).maybeSingle()
  // banco ainda sem a coluna detalhes (migração 039): lê sem ela
  const data = com.error ? (await db.from('vendas').select(CAMPOS).eq('id', id).in('produto', PRODUTOS_COMPRA).maybeSingle()).data : com.data
  return (data as Linha | null) ?? null
}

/**
 * Confere na InfinitePay, grava o pagamento (uma vez só) e libera sozinho.
 * Chamado pelo webhook e pela volta do comprador; o primeiro que chegar
 * libera. 'erro' = não deu para conferir agora (o webhook pede para repetir).
 */
export async function confirmarPagamentoCompra(
  c: { orderNsu: string; transactionNsu: string; slug: string; comprovante?: string | null },
  buscar: Buscar = fetch,
  agora = new Date(),
  origem: string = SITE
): Promise<{ estado: EstadoPagamentoCompra; pedido?: PedidoCompra }> {
  const orderNsu = String(c.orderNsu ?? '').trim()
  const transactionNsu = String(c.transactionNsu ?? '').trim().slice(0, 100)
  const slug = String(c.slug ?? '').trim().slice(0, 100)
  if (!UUID.test(orderNsu) || !transactionNsu || !slug) return { estado: 'desconhecido' }
  const revelar = { transactionNsu, slug }

  const v = await lerPedido(orderNsu)
  if (!v || !ehProdutoCompra(v.produto)) return { estado: 'desconhecido' }
  if (v.pago_em) return { estado: 'pago', pedido: montarPedido(v, revelar, agora) }

  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { estado: 'erro', pedido: montarPedido(v, null, agora) }
  const conf = await conferirPagamentoInfinitePay({ handle: cfg.infinitepay, orderNsu, transactionNsu, slug }, buscar)
  if (!conf) return { estado: 'erro', pedido: montarPedido(v, null, agora) }
  if (!conf.pago) return { estado: 'nao-pago', pedido: montarPedido(v, null, agora) }

  const db = createTarefixAdmin()
  const { data: venda } = await db.from('vendas').select('empresa, valor_centavos').eq('id', orderNsu).maybeSingle()
  const comprovante = typeof c.comprovante === 'string' && /^https:\/\/\S+$/.test(c.comprovante) ? c.comprovante.slice(0, 500) : null
  const { data: gravou } = await db
    .from('vendas')
    .update({
      pago_em: agora.toISOString(),
      pago_centavos: conf.pagoCentavos ?? conf.valorCentavos,
      pago_metodo: conf.metodo,
      pago_parcelas: conf.parcelas,
      transacao_nsu: transactionNsu,
      fatura_slug: slug,
      comprovante_url: comprovante,
    })
    .eq('id', orderNsu)
    .is('pago_em', null)
    .select('id')
  if (gravou?.length && v.status === 'pendente') {
    const pedidoCentavos = (venda?.valor_centavos as number | undefined) ?? 0
    if (conf.valorCentavos !== null && conf.valorCentavos < pedidoCentavos) {
      // pagou menos que o pedido: não libera sozinho, o admin confere
      const nome = v.produto === 'combo' && ehDetalhesCombo(v.detalhes) ? `Combo ${nomeDoCombo(v.detalhes.itens)}` : PRODUTO[v.produto as ProdutoCompra].nome
      const pago = v.produto === 'unidade' || v.produto === 'unidade-bm' ? 'paga' : 'pago'
      const forma = rotuloMetodo(conf.metodo, conf.parcelas)
      await avisarAdminTarefix(`${nome} ${pago} com valor menor: ${venda?.empresa} · ${reaisCompletos(conf.valorCentavos)} (pedido era ${reaisCompletos(pedidoCentavos)}) · ${forma}. Confira e aprove.`, {
        titulo: `💰 ${nome} ${pago} com valor menor`,
        corpo: `${venda?.empresa} · ${reaisCompletos(conf.valorCentavos)} (pedido era ${reaisCompletos(pedidoCentavos)}) · ${forma}. Confira e aprove no painel.`,
        url: URL_ADMIN_VENDAS,
        tag: `compra-paga:${orderNsu}`,
      })
    } else {
      await liberarPedidoPago(orderNsu, origem, buscar, agora)
    }
  }
  if (gravou?.length) {
    // o push "💰 Venda" do BarberMeta (central de vendas)
    await avisarVendaNoCelular({
      produto: nomeDoProdutoCheckout(v.produto, v.detalhes),
      cliente: (venda?.empresa as string | undefined) ?? '',
      centavos: conf.pagoCentavos ?? conf.valorCentavos ?? ((venda?.valor_centavos as number | undefined) ?? 0),
      forma: rotuloMetodo(conf.metodo, conf.parcelas),
      canal: 'checkout',
      chave: orderNsu,
    }, agora)
    // Pixel da Meta: Purchase pelo servidor (o navegador manda o mesmo, com o mesmo id, no obrigado)
    await enviarEventoDaVenda(orderNsu, 'Purchase', undefined, agora)
  }
  const depois = (await lerPedido(orderNsu)) ?? v
  return { estado: 'pago', pedido: montarPedido(depois, revelar, agora) }
}

/** Situação de um pedido (para o /comprar/obrigado sem os dados da volta: não mostra o login). */
export async function situacaoPedidoCompra(id: string, agora = new Date()): Promise<{ estado: EstadoPagamentoCompra; pedido?: PedidoCompra }> {
  if (!UUID.test(id ?? '')) return { estado: 'desconhecido' }
  const v = await lerPedido(id)
  if (!v) return { estado: 'desconhecido' }
  return { estado: v.pago_em ? 'pago' : 'nao-pago', pedido: montarPedido(v, null, agora) }
}
