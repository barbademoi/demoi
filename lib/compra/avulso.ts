/**
 * CHECKOUT DOS PRODUTOS AVULSOS · consultoria individual, mentoria de 6 meses
 * e o que mais for cadastrado em /admin/vendas (tarefix.produtos_avulsos).
 *
 * Mesma InfinitePay (Pix ou cartão) e mesma tabela de vendas do checkout
 * próprio, com produto 'avulso' e o produto escolhido em `detalhes`. Não há
 * acesso para liberar: pagou, a venda fica "liberada", o admin recebe o push
 * "💰 Venda" no BarberMeta e a pessoa vê a tela de pagamento aprovado com o
 * WhatsApp para combinar o começo.
 *
 * Página: /comprar/p/[slug] · volta: /comprar/p/[slug]/obrigado ·
 * webhook: /api/comprar/avulso
 */

import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { conferirPagamentoInfinitePay, criarLinkInfinitePay, rotuloMetodo, UUID } from '@/lib/tarefix/infinitepay'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { avisarVendaNoCelular } from '@/lib/centralVendas/dados'
import { campoLink } from '@/lib/centralVendas/visita'
import { enviarEventoDaVenda } from '@/lib/meta/capi'
import { compraParaPixel, type CompraPixel } from '@/lib/meta/eventos'

type Buscar = typeof fetch

export interface ProdutoAvulsoPublico {
  id: string
  slug: string
  nome: string
  descricao: string
  preco_centavos: number
}

export interface DadosAvulso {
  nome?: string
  email?: string
  whatsapp?: string
  /** campo-isca: gente não preenche */
  site?: string
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/

export async function lerProdutoAvulso(slug: string): Promise<ProdutoAvulsoPublico | null> {
  if (!SLUG.test(slug ?? '') || slug.length > 60) return null
  const { data } = await createTarefixAdmin()
    .from('produtos_avulsos')
    .select('id, slug, nome, descricao, preco_centavos')
    .eq('slug', slug)
    .eq('ativo', true)
    .eq('checkout', true)
    .maybeSingle()
  return (data as ProdutoAvulsoPublico | null) ?? null
}

/** Regras do formulário (o mesmo texto de erro na tela e no servidor). */
export function validarDadosAvulso(d: DadosAvulso): { ok: true; nome: string; email: string; whatsapp: string } | { ok: false; erro: string } {
  const nome = String(d.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (nome.length < 3) return { ok: false, erro: 'Escreva seu nome completo.' }
  const email = String(d.email ?? '').trim().toLowerCase().slice(0, 160)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: 'Confira o e-mail.' }
  let zap = String(d.whatsapp ?? '').replace(/\D/g, '')
  if (zap.startsWith('55') && zap.length >= 12) zap = zap.slice(2)
  if (zap.length < 10 || zap.length > 11) return { ok: false, erro: 'Confira o WhatsApp com DDD.' }
  return { ok: true, nome, email, whatsapp: zap }
}

/** id: o pedido novo (para o evento da Meta) */
export type RespostaCheckoutAvulso = { ok: true; url: string; id?: string } | { ok: false; erro: string }

/** "Ir para o pagamento": grava o pedido e devolve o link da InfinitePay. */
export async function abrirCheckoutAvulso(
  slug: string,
  d: DadosAvulso,
  origem: string,
  podeCadastrar: () => Promise<boolean>,
  agora = new Date(),
  buscar: Buscar = fetch,
): Promise<RespostaCheckoutAvulso> {
  if (d.site) return { ok: false, erro: 'Não deu certo. Tente de novo.' }
  const produto = await lerProdutoAvulso(slug)
  if (!produto) return { ok: false, erro: 'Este produto não está mais à venda.' }
  const v = validarDadosAvulso(d)
  if (!v.ok) return v
  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { ok: false, erro: 'O pagamento on-line está fora do ar. Me chama no WhatsApp que eu te mando o Pix.' }

  const db = createTarefixAdmin()
  const detalhes = { tipo: 'avulso', produto_id: produto.id, slug: produto.slug, nome: produto.nome }
  const campos = {
    nome: v.nome,
    email: v.email,
    whatsapp: v.whatsapp,
    empresa: v.nome,
    valor_centavos: produto.preco_centavos,
    comprado_em: agora.toISOString(),
    forma_pagamento: 'checkout',
    simulado: false,
    detalhes,
    ...campoLink(),
  }
  // reaproveita o pedido aberto da mesma pessoa para o mesmo produto
  const { data: abertos } = await db
    .from('vendas')
    .select('id, detalhes')
    .eq('produto', 'avulso')
    .eq('status', 'pendente')
    .is('pago_em', null)
    .eq('email', v.email)
    .order('criado_em', { ascending: false })
    .limit(5)
  const aberto = (abertos ?? []).find((x) => (x.detalhes as { produto_id?: string } | null)?.produto_id === produto.id)
  let id: string
  if (aberto) {
    const { error } = await db.from('vendas').update(campos).eq('id', aberto.id)
    if (error) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
    id = aberto.id as string
  } else {
    if (!(await podeCadastrar())) return { ok: false, erro: 'Muitos pedidos seguidos daqui. Tente de novo mais tarde.' }
    const { data: novo, error } = await db.from('vendas').insert({ ...campos, produto: 'avulso', status: 'pendente' }).select('id').single()
    if (error || !novo) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
    id = novo.id as string
  }

  const link = await criarLinkInfinitePay(
    {
      handle: cfg.infinitepay,
      orderNsu: id,
      valorCentavos: produto.preco_centavos,
      descricao: produto.nome.slice(0, 100),
      cliente: { nome: v.nome, email: v.email, whatsapp: v.whatsapp },
      redirectUrl: `${origem}/comprar/p/${produto.slug}/obrigado`,
      webhookUrl: `${origem}/api/comprar/avulso`,
    },
    buscar,
  )
  if (!link.ok) {
    console.error('[compra/avulso]', link.erro)
    await avisarAdminTarefix(`Checkout com problema (${produto.nome}): ${link.erro}`, {
      titulo: '⚠️ Checkout com problema',
      corpo: `${produto.nome}: ${link.erro.slice(0, 140)}`,
      url: '/admin/vendas',
      tag: 'avulso-checkout-erro',
    })
    return { ok: false, erro: 'O pagamento on-line não abriu agora. Tente de novo em instantes ou me chama no WhatsApp.' }
  }
  await db.from('vendas').update({ checkout_url: link.url }).eq('id', id)
  return { ok: true, url: link.url, id }
}

export type EstadoAvulso = 'pago' | 'nao-pago' | 'desconhecido' | 'erro'

export interface PedidoAvulso {
  id: string
  produto: string
  nome: string
  valorCentavos: number
  forma: string | null
  checkoutUrl: string | null
  /** Purchase do Pixel no obrigado (só compra paga há menos de 48h) */
  pixel: CompraPixel | null
}

interface LinhaAvulso {
  id: string
  nome: string
  empresa: string
  email: string
  valor_centavos: number
  pago_centavos: number | null
  status: string
  pago_em: string | null
  pago_metodo: string | null
  pago_parcelas: number | null
  checkout_url: string | null
  detalhes: { nome?: string; slug?: string } | null
}

async function lerPedidoAvulso(id: string): Promise<LinhaAvulso | null> {
  const { data } = await createTarefixAdmin()
    .from('vendas')
    .select('id, nome, empresa, email, valor_centavos, pago_centavos, status, pago_em, pago_metodo, pago_parcelas, checkout_url, detalhes')
    .eq('id', id)
    .eq('produto', 'avulso')
    .maybeSingle()
  return (data as LinhaAvulso | null) ?? null
}

function montar(v: LinhaAvulso, agora: Date = new Date()): PedidoAvulso {
  return {
    id: v.id,
    produto: v.detalhes?.nome ?? 'Produto',
    nome: v.nome.split(' ')[0] ?? '',
    valorCentavos: v.valor_centavos,
    forma: v.pago_em ? rotuloMetodo(v.pago_metodo, v.pago_parcelas) : null,
    checkoutUrl: v.checkout_url,
    pixel: compraParaPixel({ ...v, produto: 'avulso' }, agora),
  }
}

/**
 * Confere na InfinitePay e grava o pagamento uma vez só (webhook e volta do
 * comprador chegam quase juntos; o primeiro grava e avisa).
 */
export async function confirmarPagamentoAvulso(
  c: { orderNsu: string; transactionNsu: string; slug: string; comprovante?: string | null },
  buscar: Buscar = fetch,
  agora = new Date(),
): Promise<{ estado: EstadoAvulso; pedido?: PedidoAvulso }> {
  const orderNsu = String(c.orderNsu ?? '').trim()
  const transactionNsu = String(c.transactionNsu ?? '').trim().slice(0, 100)
  const slug = String(c.slug ?? '').trim().slice(0, 100)
  if (!UUID.test(orderNsu) || !transactionNsu || !slug) return { estado: 'desconhecido' }
  const v = await lerPedidoAvulso(orderNsu)
  if (!v) return { estado: 'desconhecido' }
  if (v.pago_em) return { estado: 'pago', pedido: montar(v) }

  const cfg = await lerConfigExtrafix()
  if (!cfg.infinitepay) return { estado: 'erro', pedido: montar(v) }
  const conf = await conferirPagamentoInfinitePay({ handle: cfg.infinitepay, orderNsu, transactionNsu, slug }, buscar)
  if (!conf) return { estado: 'erro', pedido: montar(v) }
  if (!conf.pago) return { estado: 'nao-pago', pedido: montar(v) }

  const comprovante = typeof c.comprovante === 'string' && /^https:\/\/\S+$/.test(c.comprovante) ? c.comprovante.slice(0, 500) : null
  const pagoCentavos = conf.pagoCentavos ?? conf.valorCentavos ?? v.valor_centavos
  const pagouTudo = conf.valorCentavos === null || conf.valorCentavos >= v.valor_centavos
  const { data: gravou } = await createTarefixAdmin()
    .from('vendas')
    .update({
      pago_em: agora.toISOString(),
      pago_centavos: pagoCentavos,
      pago_metodo: conf.metodo,
      pago_parcelas: conf.parcelas,
      transacao_nsu: transactionNsu,
      fatura_slug: slug,
      comprovante_url: comprovante,
      // nada para liberar: pagou o valor do pedido, a venda está feita
      ...(pagouTudo ? { status: 'liberada', revisado_em: agora.toISOString(), liberada_auto: true } : {}),
    })
    .eq('id', orderNsu)
    .is('pago_em', null)
    .select('id')
  if (gravou?.length) {
    const produto = v.detalhes?.nome ?? 'Produto avulso'
    await avisarVendaNoCelular({
      produto,
      cliente: v.nome,
      centavos: pagoCentavos,
      forma: rotuloMetodo(conf.metodo, conf.parcelas),
      canal: 'checkout',
      chave: orderNsu,
    }, agora)
    // Pixel da Meta: Purchase pelo servidor (o navegador manda o mesmo, com o mesmo id, no obrigado)
    await enviarEventoDaVenda(orderNsu, 'Purchase', undefined, agora)
    if (!pagouTudo) {
      await avisarAdminTarefix(`${produto} pago com valor menor: ${v.nome} · confira em Minhas vendas.`, {
        titulo: `💰 ${produto} pago com valor menor`,
        corpo: `${v.nome}. Confira em Minhas vendas.`,
        url: '/admin/vendas',
        tag: `avulso-pago:${orderNsu}`,
      })
    }
  }
  const depois = (await lerPedidoAvulso(orderNsu)) ?? v
  return { estado: 'pago', pedido: montar(depois) }
}

/** Situação do pedido sem os dados da volta (botão "Já paguei · atualizar"). */
export async function situacaoPedidoAvulso(id: string): Promise<{ estado: EstadoAvulso; pedido?: PedidoAvulso }> {
  if (!UUID.test(id ?? '')) return { estado: 'desconhecido' }
  const v = await lerPedidoAvulso(id)
  if (!v) return { estado: 'desconhecido' }
  return { estado: v.pago_em ? 'pago' : 'nao-pago', pedido: montar(v) }
}
