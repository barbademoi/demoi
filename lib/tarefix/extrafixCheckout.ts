import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { ABERTURA, compraNoLancamento, implantacaoDaCompra, LANCAMENTO, quandoTexto, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra, validarCompra, type DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { conferirPagamentoInfinitePay, criarLinkInfinitePay, rotuloMetodo, UUID } from '@/lib/tarefix/infinitepay'

/**
 * EXTRAFIX · compra pelo checkout da InfinitePay.
 * 1. "Ir pro pagamento": o pedido nasce pendente (ou o pendente do mesmo
 *    e-mail é atualizado), e a InfinitePay cria o link com o preço da hora
 *    (order_nsu = id da venda). O comprador vai pro checkout (Pix ou cartão).
 * 2. Pagou: o webhook e a volta pro /obrigado conferem na InfinitePay
 *    (payment_check) e gravam o pagamento; o admin recebe "💰 Extrafix pago"
 *    e aprova com um toque (a mensagem com o acesso sai pronta).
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
        url: '/tarefix/painel/acessos#compras-extrafix',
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

/** Pedido pendente do mesmo e-mail (reaproveita) ou um novo. */
async function pedidoPendente(v: Venda, podeCadastrar: () => Promise<boolean>): Promise<{ ok: true; id: string; jaPago: boolean } | { ok: false; erro: string }> {
  const db = createTarefixAdmin()
  const { data: abertas } = await db
    .from('vendas')
    .select('id, pago_em')
    .eq('status', 'pendente')
    .eq('email', v.email)
    .eq('produto', 'extrafix')
    .order('criado_em', { ascending: false })
    .limit(1)
  const aberta = abertas?.[0] as { id: string; pago_em: string | null } | undefined
  if (aberta?.pago_em) return { ok: true, id: aberta.id, jaPago: true }
  const campos = { ...v, forma_pagamento: 'checkout', payer_name: null }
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
  | { ok: true; url: string }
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
  return { ok: true, url: link.url }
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

export type PedidoConfirmado = { id: string; implantacao: string | null; checkoutUrl: string | null; comprovante: string | null; metodo: string | null; parcelas: number | null }

/**
 * Confere na InfinitePay e grava o pagamento (uma vez só). Chamado pelo
 * webhook e pela volta do comprador; o primeiro que chegar avisa o admin.
 * 'erro' = não deu para conferir agora (o webhook pede para tentar de novo).
 */
export async function confirmarPagamentoExtrafix(
  c: { orderNsu: string; transactionNsu: string; slug: string; comprovante?: string | null },
  buscar: Buscar = fetch,
  agora = new Date()
): Promise<{ estado: EstadoPagamento; pedido?: PedidoConfirmado }> {
  const orderNsu = String(c.orderNsu ?? '').trim()
  const transactionNsu = String(c.transactionNsu ?? '').trim().slice(0, 100)
  const slug = String(c.slug ?? '').trim().slice(0, 100)
  if (!UUID.test(orderNsu) || !transactionNsu || !slug) return { estado: 'desconhecido' }

  const db = createTarefixAdmin()
  const { data: v } = await db
    .from('vendas')
    .select('id, empresa, status, valor_centavos, implantacao, simulado, pago_em, pago_metodo, pago_parcelas, checkout_url, comprovante_url')
    .eq('id', orderNsu)
    .eq('produto', 'extrafix')
    .maybeSingle()
  if (!v) return { estado: 'desconhecido' }
  const pedido = (pago: { metodo: string | null; parcelas: number | null; comprovante: string | null }): PedidoConfirmado => ({
    id: v.id as string,
    implantacao: (v.implantacao as string | null) ?? null,
    checkoutUrl: (v.checkout_url as string | null) ?? null,
    ...pago,
  })
  if (v.pago_em) return { estado: 'pago', pedido: pedido({ metodo: v.pago_metodo as string | null, parcelas: v.pago_parcelas as number | null, comprovante: v.comprovante_url as string | null }) }

  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { estado: 'erro', pedido: pedido({ metodo: null, parcelas: null, comprovante: null }) }
  const conf = await conferirPagamentoInfinitePay({ handle: cfg.infinitepay, orderNsu, transactionNsu, slug }, buscar)
  if (!conf) return { estado: 'erro', pedido: pedido({ metodo: null, parcelas: null, comprovante: null }) }
  if (!conf.pago) return { estado: 'nao-pago', pedido: pedido({ metodo: null, parcelas: null, comprovante: null }) }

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
    const valor = conf.valorCentavos ?? (v.valor_centavos as number)
    const diferente = conf.valorCentavos !== null && conf.valorCentavos < (v.valor_centavos as number) ? ` (pedido era ${reaisDeCentavos(v.valor_centavos as number)})` : ''
    const forma = rotuloMetodo(conf.metodo, conf.parcelas)
    const teste = v.simulado ? ' [teste]' : ''
    await avisarAdminTarefix(`Extrafix pago: ${v.empresa} · ${reaisDeCentavos(valor)}${diferente} · ${forma}${teste}. Aprove para mandar o acesso.`, {
      titulo: `💰 Extrafix pago${teste}`,
      corpo: `${v.empresa} · ${reaisDeCentavos(valor)}${diferente} · ${forma}. Toque para aprovar e mandar o acesso.`,
      url: '/tarefix/painel/acessos#compras-extrafix',
      icone: ICONE_EXTRAFIX,
      tag: `extrafix-pago:${v.id}`,
    })
  }
  return { estado: 'pago', pedido: pedido({ metodo: conf.metodo, parcelas: conf.parcelas, comprovante }) }
}

/** Situação de um pedido (para o /obrigado sem os dados da volta). */
export async function situacaoPedidoExtrafix(id: string): Promise<{ estado: EstadoPagamento; pedido?: PedidoConfirmado }> {
  if (!UUID.test(id ?? '')) return { estado: 'desconhecido' }
  const { data: v } = await createTarefixAdmin()
    .from('vendas')
    .select('id, implantacao, pago_em, pago_metodo, pago_parcelas, checkout_url, comprovante_url')
    .eq('id', id)
    .eq('produto', 'extrafix')
    .maybeSingle()
  if (!v) return { estado: 'desconhecido' }
  return {
    estado: v.pago_em ? 'pago' : 'nao-pago',
    pedido: { id: v.id as string, implantacao: v.implantacao as string | null, checkoutUrl: v.checkout_url as string | null, comprovante: v.comprovante_url as string | null, metodo: v.pago_metodo as string | null, parcelas: v.pago_parcelas as number | null },
  }
}
