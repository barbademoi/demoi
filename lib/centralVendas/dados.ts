/**
 * CENTRAL DE VENDAS · leitura e gravação (só no servidor).
 *
 *  - lerVendasCentral: tudo o que já foi vendido, num formato só.
 *  - registrarVendaHotmart: chamado pelo webhook da Hotmart.
 *  - avisarVendaNoCelular: o push para o admin a cada venda paga (no app Demôi Fire)
 *    (checkout próprio, Extrafix, produtos avulsos e Hotmart).
 *
 * Nada aqui pode derrubar quem chama: venda paga é venda paga, o aviso e o
 * registro são extras. Todo erro vira log.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { configPush } from '@/lib/push/config'
import { enviarPara, inscricoesDosDonos } from '@/lib/push/enviar'
import {
  daVendaCheckout, daVendaExterna, diaSP, reaisCurto, textoDoAviso,
  type Canal, type LinhaCheckout, type LinhaExterna, type VendaCentral,
} from './regras'
import { vendaDoEventoHotmart } from './hotmart'
import { avisarFire, ICONE_FIRE } from './avisoFire'
import { TAXAS_PADRAO, ehCategoria, taxaValida, type Custo, type Taxas } from './lucro'

const COLUNAS_CHECKOUT = 'id, produto, status, empresa, nome, email, whatsapp, valor_centavos, pago_centavos, pago_em, comprado_em, criado_em, pago_metodo, pago_parcelas, forma_pagamento, simulado, detalhes, origem, link'
const COLUNAS_EXTERNAS = 'id, origem, produto, cliente, email, whatsapp, valor_centavos, liquido_centavos, status, forma, data, observacao, link'
const PAGINA = 1000
/** Os avisos de venda chegam com o ícone do Demôi Fire. */
export { ICONE_FIRE }

async function lerTudo<T>(tabela: string, colunas: string, ordem: string): Promise<T[]> {
  const db = createTarefixAdmin()
  const out: T[] = []
  for (let de = 0; de < 50_000; de += PAGINA) {
    const { data, error } = await db.from(tabela).select(colunas).order(ordem, { ascending: false }).range(de, de + PAGINA - 1)
    if (error) throw new Error(`${tabela}: ${error.message}`)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGINA) break
  }
  return out
}

export async function lerVendasCentral(): Promise<VendaCentral[]> {
  const [checkout, externas] = await Promise.all([
    lerTudo<LinhaCheckout>('vendas', COLUNAS_CHECKOUT, 'criado_em'),
    lerTudo<LinhaExterna>('vendas_externas', COLUNAS_EXTERNAS, 'data'),
  ])
  const out: VendaCentral[] = []
  for (const v of checkout) {
    const c = daVendaCheckout(v)
    if (c) out.push(c)
  }
  for (const v of externas) out.push(daVendaExterna(v))
  return out
}

/** As taxas de cada forma de pagamento (tarefix.central_config). Sem a linha, as padrão. */
export async function lerTaxas(): Promise<Taxas> {
  const { data } = await createTarefixAdmin()
    .from('central_config')
    .select('taxa_pix, taxa_cartao, taxa_parcelado, taxa_manual, taxa_hotmart')
    .eq('id', 1)
    .maybeSingle()
  if (!data) return TAXAS_PADRAO
  const ler = (v: unknown, padrao: number) => taxaValida(v) ?? padrao
  return {
    pix: ler(data.taxa_pix, TAXAS_PADRAO.pix),
    cartao: ler(data.taxa_cartao, TAXAS_PADRAO.cartao),
    parcelado: ler(data.taxa_parcelado, TAXAS_PADRAO.parcelado),
    manual: ler(data.taxa_manual, TAXAS_PADRAO.manual),
    hotmart: ler(data.taxa_hotmart, TAXAS_PADRAO.hotmart),
  }
}

/** Todos os custos lançados (são poucos: um por gasto ou por assinatura). */
export async function lerCustos(): Promise<Custo[]> {
  const { data, error } = await createTarefixAdmin()
    .from('custos')
    .select('id, data, descricao, categoria, valor_centavos, recorrente, fim, origem')
    .order('data', { ascending: false })
    .limit(5000)
  if (error) throw new Error(`custos: ${error.message}`)
  return (data ?? []).map((c) => ({
    id: String(c.id),
    data: String(c.data),
    descricao: String(c.descricao),
    categoria: ehCategoria(c.categoria) ? c.categoria : 'outros',
    valorCentavos: Number(c.valor_centavos) || 0,
    recorrente: Boolean(c.recorrente),
    fim: c.fim ? String(c.fim) : null,
    origem: c.origem === 'meta_ads' ? 'meta_ads' : 'manual',
  }))
}

/** Vendas pagas de hoje (Brasília), para o "Hoje: 3 vendas, R$ 241" do aviso. */
async function totaisDeHoje(agora: Date): Promise<{ vendas: number; totalCentavos: number } | null> {
  try {
    const hoje = diaSP(agora)
    const todas = await lerVendasCentral()
    const pagas = todas.filter((v) => v.status === 'pago' && diaSP(new Date(v.data)) === hoje)
    return { vendas: pagas.length, totalCentavos: pagas.reduce((s, v) => s + v.valorCentavos, 0) }
  } catch {
    return null
  }
}

/**
 * Push no BarberMeta para o admin (todos os aparelhos em que ele ativou as
 * notificações). A tag é da venda: duas vendas seguidas não se apagam.
 */
/** Os aparelhos do admin com as notificações do BarberMeta ligadas. */
export async function aparelhosDoAdmin() {
  const { data: admins } = await createTarefixAdmin().from('admins').select('user_id')
  const ids = (admins ?? []).map((a) => a.user_id as string).filter(Boolean)
  if (!ids.length) return null
  const admin = createAdminClient()
  const cfg = await configPush(admin)
  if (!cfg) return null
  const inscricoes = Array.from((await inscricoesDosDonos(admin, ids)).values()).flat()
  return inscricoes.length ? { admin, cfg, inscricoes } : null
}

export async function avisarVendaNoCelular(
  v: { produto: string; cliente: string; centavos: number; forma: string | null; canal: Canal; chave: string },
  agora: Date = new Date(),
): Promise<void> {
  try {
    const texto = textoDoAviso(v, await totaisDeHoje(agora))
    const msg = { ...texto, url: '/admin/vendas', tag: `venda:${v.chave}`, icone: ICONE_FIRE }
    // o aviso vai para o app Demôi Fire e o 2.0 do admin 2; sem nenhum dos dois, segue pelo BarberMeta
    if ((await avisarFire(msg)).inscritos > 0) return
    const alvo = await aparelhosDoAdmin()
    if (!alvo) return
    await enviarPara(alvo.admin, alvo.inscricoes, msg, alvo.cfg)
  } catch (e) {
    console.error('[central-vendas] aviso no celular', e)
  }
}

/** Aviso de reembolso (Hotmart): o faturamento do dia muda, melhor saber. */
async function avisarReembolso(v: { produto: string; cliente: string; centavos: number; chave: string }): Promise<void> {
  try {
    const msg = {
      titulo: `↩️ Reembolso: ${v.produto} · ${reaisCurto(v.centavos)}`,
      corpo: `${v.cliente || 'Cliente'} · Hotmart. Já saiu do faturamento.`,
      url: '/admin/vendas/pagamentos',
      tag: `reembolso:${v.chave}`,
      icone: ICONE_FIRE,
    }
    if ((await avisarFire(msg)).inscritos > 0) return
    const alvo = await aparelhosDoAdmin()
    if (!alvo) return
    await enviarPara(alvo.admin, alvo.inscricoes, msg, alvo.cfg)
  } catch (e) {
    console.error('[central-vendas] aviso de reembolso', e)
  }
}

/**
 * Webhook da Hotmart → tarefix.vendas_externas.
 *   - aprovada: entra uma vez só (a transação é única) e avisa no celular;
 *   - reembolso/chargeback: marca a venda (ou cria já reembolsada);
 *   - cancelada: só vale para quem ainda não tinha pago.
 */
export async function registrarVendaHotmart(evento: string, campos: Record<string, unknown>, agora: Date = new Date()): Promise<void> {
  try {
    const v = vendaDoEventoHotmart(evento, campos, agora)
    if (!v) return
    const db = createTarefixAdmin()
    const linha = { origem: 'hotmart', ...v }

    if (v.status === 'pago') {
      const { data, error } = await db
        .from('vendas_externas')
        .upsert(linha, { onConflict: 'transacao', ignoreDuplicates: true })
        .select('id')
      if (error) throw error
      if (data?.length) {
        await avisarVendaNoCelular({ produto: v.produto, cliente: v.cliente, centavos: v.valor_centavos, forma: v.forma, canal: 'hotmart', chave: v.transacao }, agora)
      }
      return
    }

    const { data: atual } = await db.from('vendas_externas').select('id, status').eq('transacao', v.transacao).maybeSingle()
    if (!atual) {
      const { error } = await db.from('vendas_externas').insert(linha)
      if (error && (error as { code?: string }).code !== '23505') throw error
      return
    }
    const deveMudar = v.status === 'reembolsado' ? atual.status !== 'reembolsado' : atual.status === 'pendente'
    if (!deveMudar) return
    const { error } = await db.from('vendas_externas').update({ status: v.status }).eq('id', atual.id)
    if (error) throw error
    if (v.status === 'reembolsado' && atual.status === 'pago') {
      await avisarReembolso({ produto: v.produto, cliente: v.cliente, centavos: v.valor_centavos, chave: v.transacao })
    }
  } catch (e) {
    console.error('[central-vendas] venda da Hotmart', evento, e)
  }
}
