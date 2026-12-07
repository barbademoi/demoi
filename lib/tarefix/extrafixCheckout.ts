import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { ABERTURA, compraNoLancamento, implantacaoDaCompra, LANCAMENTO, quandoTexto, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra, validarCompra, type DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { conferirPagamentoInfinitePay, criarLinkInfinitePay, rotuloMetodo, UUID } from '@/lib/tarefix/infinitepay'
import { decifrarAcesso } from '@/lib/tarefix/extrafixCifra'
import { liberarCompraPaga, mascararEmail, SITE } from '@/lib/tarefix/extrafixEntrega'
import { avisarVendaNoCelular } from '@/lib/centralVendas/dados'
import { campoLink } from '@/lib/centralVendas/visita'
import { enviarEventoDaVenda } from '@/lib/meta/capi'
import { compraParaPixel, type CompraPixel } from '@/lib/meta/eventos'

/**
 * EXTRAFIX · compra pelo checkout da InfinitePay.
 * 1. "Ir pro pagamento": o pedido nasce pendente (ou o pendente do mesmo
 *    e-mail é atualizado), e a InfinitePay cria o link com o preço da hora
 *    (order_nsu = id da venda). O comprador vai pro checkout (Pix ou cartão).
 * 2. Pagou: o webhook e a volta pro /obrigado conferem na InfinitePay
 *    (payment_check), gravam o pagamento e liberam sozinhos: conta criada,
 *    login na tela e por e-mail (extrafixEntrega). O admin recebe
 *    "✅ Extrafix vendido".
 * Só o servidor usa este módulo.
 */

type Buscar = (url: string, init: RequestInit) => Promise<Response>

export const DESCRICAO_EXTRAFIX = 'Extrafix · plano de vendas de extras (1 ano)'
const EMAIL_TESTE = 'teste-checkout@barbermeta.com.br'

/** Endereço público do site (o www, que é onde o domínio serve). */
export function origemPublica(host: string | null | undefined): string {
  const h = (host ?? '').trim().toLowerCase() || 'www.barbermeta.com.br'
  if (h === 'barbermeta.com.br') return 'https://www.barbermeta.com.br'
  return `${h.startsWith('localhost') || h.startsWith('127.') ? 'http' : 'https'}://${h}`
}

/** Guarda o erro (o painel mostra) e avisa o admin no máximo a cada 30 min. */
async function anotarErroCheckout(erro: string, quando = new Date()) {
  console.error('[extrafix/checkout]', erro)
  try {
    const db = createTarefixAdmin()
    const { data } = await db.from('extrafix_config').select('checkout_erro_em').eq('id', 1).maybeSingle()
    const ultimo = data?.checkout_erro_em ? new Date(data.checkout_erro_em as string).getTime() : 0
    await db.from('extrafix_config').upsert({ id: 1, checkout_erro: erro.slice(0, 400), checkout_erro_em: quando.toISOString() }, { onConflict: 'id' })
    if (quando.getTime() - ultimo > 30 * 60 * 1000) {
      await avisarAdminTarefix(`Checkout do Extrafix com problema: ${erro}`, {
        titulo: '⚠️ Checkout do Extrafix com problema',
        corpo: `${erro.slice(0, 140)} · Enquanto isso, a página mostra o Pix/WhatsApp.`,
        url: '/admin/vendas/pagamentos#compras-extrafix',
        icone: ICONE_EXTRAFIX,
        tag: 'extrafix-checkout-erro',
      })
    }
  } catch {
    // o aviso não pode derrubar a compra
  }
}

async function limparErroCheckout() {
  try {
    await createTarefixAdmin().from('extrafix_config').update({ checkout_erro: null, checkout_erro_em: null }).eq('id', 1).not('checkout_erro', 'is', null)
  } catch {
    // tanto faz
  }
}

type Venda = {
  nome: string
  email: string
  whatsapp: string
  empresa: string
  valor_centavos: number
  barbeiros: number
  comprado_em: string
  lancamento: boolean
  implantacao: string
  simulado: boolean
  origem: string | null
}

/**
 * Pedido pendente do mesmo e-mail (reaproveita) ou um novo. Quem já pagou
 * (pendente pago, ou liberado nos últimos 30 dias) não paga de novo.
 */
async function pedidoPendente(v: Venda, podeCadastrar: () => Promise<boolean>): Promise<{ ok: true; id: string; jaPago: boolean } | { ok: false; erro: string }> {
  const db = createTarefixAdmin()
  const { data: ultimas } = await db
    .from('vendas')
    .select('id, status, pago_em, criado_em')
    .in('status', ['pendente', 'liberada'])
    .eq('email', v.email)
    .eq('produto', 'extrafix')
    .order('criado_em', { ascending: false })
    .limit(5)
  const lista = (ultimas ?? []) as { id: string; status: string; pago_em: string | null; criado_em: string }[]
  const trintaDias = new Date(new Date(v.comprado_em).getTime() - 30 * 24 * 3600_000).toISOString()
  const paga = lista.find((x) => x.pago_em && (x.status === 'pendente' || x.pago_em >= trintaDias))
  if (paga) return { ok: true, id: paga.id, jaPago: true }
  const aberta = lista.find((x) => x.status === 'pendente')
  const campos = { ...v, forma_pagamento: 'checkout', payer_name: null, ...campoLink() }
  if (aberta) {
    const { error } = await db.from('vendas').update(campos).eq('id', aberta.id)
    if (error) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
    return { ok: true, id: aberta.id, jaPago: false }
  }
  if (!(await podeCadastrar())) return { ok: false, erro: 'Muitos pedidos seguidos daqui. Tente de novo mais tarde.' }
  const { data: nova, error } = await db
    .from('vendas')
    .insert({ ...campos, status: 'pendente', produto: 'extrafix' })
    .select('id')
    .single()
  if (error || !nova) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
  return { ok: true, id: nova.id as string, jaPago: false }
}

export type RespostaCheckout =
  /** id: o pedido novo (para o evento da Meta); sem id quando já estava pago */
  | { ok: true; url: string; id?: string }
  /** sem checkout (sem InfiniteTag ou a InfinitePay falhou): a página usa o Pix */
  | { ok: false; semCheckout: true; erro?: string }
  | { ok: false; erro: string }

/** "Ir pro pagamento": registra o pedido e devolve o link do checkout. */
export async function abrirCheckoutExtrafix(
  d: DadosCompra,
  quando: { agora: Date; simulado: boolean },
  origem: string,
  podeCadastrar: () => Promise<boolean>,
  buscar: Buscar = fetch
): Promise<RespostaCheckout> {
  if (d.site) return { ok: false, erro: 'Não deu certo. Tente de novo.' } // campo-isca
  const v = validarCompra(d)
  if (!v.ok) return v
  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { ok: false, semCheckout: true }
  const valor = precoDaCompra(quando.agora)
  if (valor === null) return { ok: false, erro: `As vendas abrem ${quandoTexto(ABERTURA)}.` }

  const { dados } = v
  const p = await pedidoPendente(
    {
      nome: dados.dono,
      email: dados.email,
      whatsapp: dados.whatsapp,
      empresa: dados.barbearia,
      valor_centavos: valor,
      barbeiros: dados.barbeiros,
      comprado_em: quando.agora.toISOString(),
      lancamento: compraNoLancamento(quando.agora) && valor === LANCAMENTO.precoLancamentoCentavos,
      implantacao: implantacaoDaCompra(quando.agora),
      simulado: quando.simulado,
      origem: dados.origem,
    },
    podeCadastrar
  )
  if (!p.ok) return p
  if (p.jaPago) return { ok: true, url: `${origem}/extrafix/comprar/obrigado?pedido=${p.id}` }

  const link = await criarLinkInfinitePay(
    {
      handle: cfg.infinitepay,
      orderNsu: p.id,
      valorCentavos: valor,
      descricao: DESCRICAO_EXTRAFIX,
      cliente: { nome: dados.dono, email: dados.email, whatsapp: dados.whatsapp },
      redirectUrl: `${origem}/extrafix/comprar/obrigado`,
      webhookUrl: `${origem}/extrafix/comprar/infinitepay`,
    },
    buscar
  )
  if (!link.ok) {
    await anotarErroCheckout(link.erro, quando.agora)
    return { ok: false, semCheckout: true, erro: link.erro }
  }
  await createTarefixAdmin().from('vendas').update({ checkout_url: link.url }).eq('id', p.id)
  if (cfg.checkoutErro) await limparErroCheckout()
  return { ok: true, url: link.url, id: p.id }
}

/**
 * Teste do admin: um pedido "teste" de R$ 1,00 (o mínimo da InfinitePay)
 * com o checkout de verdade. Pagando, o webhook marca como pago e o aviso
 * chega no celular. Depois é só descartar.
 */
export async function testarCheckoutExtrafix(origem: string, buscar: Buscar = fetch): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { ok: false, erro: 'Salve a InfiniteTag primeiro.' }
  const agora = new Date()
  const p = await pedidoPendente(
    {
      nome: 'Teste do checkout',
      email: EMAIL_TESTE,
      whatsapp: LANCAMENTO.suporte.replace(/\D/g, ''),
      empresa: 'Teste do checkout (R$ 1)',
      valor_centavos: 100,
      barbeiros: 1,
      comprado_em: agora.toISOString(),
      lancamento: false,
      implantacao: implantacaoDaCompra(agora),
      simulado: true,
      origem: 'teste',
    },
    async () => true
  )
  if (!p.ok) return p
  if (p.jaPago) return { ok: false, erro: 'O teste anterior já está pago: descarte ele na lista e teste de novo.' }
  const link = await criarLinkInfinitePay(
    {
      handle: cfg.infinitepay,
      orderNsu: p.id,
      valorCentavos: 100,
      descricao: 'Teste do checkout Extrafix',
      redirectUrl: `${origem}/extrafix/comprar/obrigado`,
      webhookUrl: `${origem}/extrafix/comprar/infinitepay`,
    },
    buscar
  )
  if (!link.ok) {
    await anotarErroCheckout(link.erro, agora)
    return { ok: false, erro: link.erro }
  }
  await createTarefixAdmin().from('vendas').update({ checkout_url: link.url }).eq('id', p.id)
  if (cfg.checkoutErro) await limparErroCheckout()
  return { ok: true, url: link.url }
}

export type EstadoPagamento = 'pago' | 'nao-pago' | 'desconhecido' | 'erro'

export type PedidoConfirmado = {
  id: string
  implantacao: string | null
  checkoutUrl: string | null
  comprovante: string | null
  metodo: string | null
  parcelas: number | null
  /** pendente | liberada | recusada | reembolsada */
  status: string
  simulado: boolean
  /** e-mail do comprador mascarado (jo***@gmail.com) */
  emailMascarado: string
  /** o e-mail com o acesso saiu */
  emailEnviado: boolean
  /** login (só para quem voltou do checkout com os dados da transação, até 48h depois) */
  acesso: { email: string; senha: string | null } | null
  /** pago há menos de 3 min (a liberação pode estar acontecendo agora) */
  pagoAgora: boolean
  /** Purchase do Pixel no obrigado (só compra paga há menos de 48h) */
  pixel: CompraPixel | null
}

const CAMPOS_PEDIDO = 'id, email, valor_centavos, pago_centavos, implantacao, status, simulado, pago_em, pago_metodo, pago_parcelas, checkout_url, comprovante_url, transacao_nsu, fatura_slug, acesso_cifrado, email_acesso_em'

type LinhaPedido = Record<string, unknown>

function montarPedido(v: LinhaPedido, revelar: { transactionNsu: string; slug: string } | null, agora: Date): PedidoConfirmado {
  const pagoEm = v.pago_em ? new Date(v.pago_em as string).getTime() : null
  const confere = Boolean(revelar && v.transacao_nsu && v.transacao_nsu === revelar.transactionNsu && v.fatura_slug === revelar.slug)
  const dentroDoPrazo = pagoEm !== null && agora.getTime() - pagoEm < 48 * 3600_000
  return {
    id: v.id as string,
    implantacao: (v.implantacao as string | null) ?? null,
    checkoutUrl: (v.checkout_url as string | null) ?? null,
    comprovante: (v.comprovante_url as string | null) ?? null,
    metodo: (v.pago_metodo as string | null) ?? null,
    parcelas: (v.pago_parcelas as number | null) ?? null,
    status: String(v.status ?? 'pendente'),
    simulado: v.simulado === true,
    emailMascarado: mascararEmail(String(v.email ?? '')),
    emailEnviado: Boolean(v.email_acesso_em),
    acesso: v.status === 'liberada' && confere && dentroDoPrazo ? decifrarAcesso(v.acesso_cifrado as string | null) : null,
    pagoAgora: pagoEm !== null && agora.getTime() - pagoEm < 3 * 60_000,
    pixel: compraParaPixel({ produto: 'extrafix', pago_em: (v.pago_em as string | null) ?? null, valor_centavos: (v.valor_centavos as number | null) ?? null, pago_centavos: (v.pago_centavos as number | null) ?? null, simulado: v.simulado === true }, agora),
  }
}

async function lerPedido(id: string): Promise<LinhaPedido | null> {
  const { data } = await createTarefixAdmin().from('vendas').select(CAMPOS_PEDIDO).eq('id', id).eq('produto', 'extrafix').maybeSingle()
  return (data as LinhaPedido | null) ?? null
}

/**
 * Confere na InfinitePay, grava o pagamento (uma vez só) e libera sozinho.
 * Chamado pelo webhook e pela volta do comprador; o primeiro que chegar
 * libera. 'erro' = não deu para conferir agora (o webhook pede para repetir).
 */
export async function confirmarPagamentoExtrafix(
  c: { orderNsu: string; transactionNsu: string; slug: string; comprovante?: string | null },
  buscar: Buscar = fetch,
  agora = new Date(),
  origem: string = SITE
): Promise<{ estado: EstadoPagamento; pedido?: PedidoConfirmado }> {
  const orderNsu = String(c.orderNsu ?? '').trim()
  const transactionNsu = String(c.transactionNsu ?? '').trim().slice(0, 100)
  const slug = String(c.slug ?? '').trim().slice(0, 100)
  if (!UUID.test(orderNsu) || !transactionNsu || !slug) return { estado: 'desconhecido' }
  const revelar = { transactionNsu, slug }

  const v = await lerPedido(orderNsu)
  if (!v) return { estado: 'desconhecido' }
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
      const forma = rotuloMetodo(conf.metodo, conf.parcelas)
      await avisarAdminTarefix(`Extrafix pago com valor menor: ${venda?.empresa} · ${reaisDeCentavos(conf.valorCentavos)} (pedido era ${reaisDeCentavos(pedidoCentavos)}) · ${forma}. Confira e aprove.`, {
        titulo: '💰 Extrafix pago com valor menor',
        corpo: `${venda?.empresa} · ${reaisDeCentavos(conf.valorCentavos)} (pedido era ${reaisDeCentavos(pedidoCentavos)}) · ${forma}. Confira e aprove no painel.`,
        url: '/admin/vendas/pagamentos#compras-extrafix',
        icone: ICONE_EXTRAFIX,
        tag: `extrafix-pago:${orderNsu}`,
      })
    } else {
      await liberarCompraPaga(orderNsu, origem, buscar, agora)
    }
  }
  if (gravou?.length && !v.simulado) {
    // o push "💰 Venda" do BarberMeta (central de vendas)
    await avisarVendaNoCelular({
      produto: 'Extrafix',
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

/** Situação de um pedido (para o /obrigado sem os dados da volta: não mostra o login). */
export async function situacaoPedidoExtrafix(id: string, agora = new Date()): Promise<{ estado: EstadoPagamento; pedido?: PedidoConfirmado }> {
  if (!UUID.test(id ?? '')) return { estado: 'desconhecido' }
  const v = await lerPedido(id)
  if (!v) return { estado: 'desconhecido' }
  return { estado: v.pago_em ? 'pago' : 'nao-pago', pedido: montarPedido(v, null, agora) }
}
