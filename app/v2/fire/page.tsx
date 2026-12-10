import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { lerCustos, lerTaxas, lerVendasCentral } from '@/lib/centralVendas/dados'
import { abertosSemPagar, mensagemRecuperacao, type LinhaPagamento } from '@/lib/centralVendas/pagamentos'
import { linkWhats } from '@/lib/centralVendas/pessoas'
import { haQuanto } from '@/lib/centralVendas/regras'
import { listarComprasExtrafix } from '@/lib/tarefix/extrafixCompra'
import { todosOsDepoimentos } from '@/lib/depoimentos/servidor'
import { montarFire, periodoFire, type TelaFireDados } from '@/lib/bm2/fire'
import TelaFire from './TelaFire'
import type { AbertoFire, DepoimentoFire, ExtrafixPendente } from './Pendencias'

export const metadata: Metadata = { title: 'Demôi Fire · BarberMeta 2.0' }
export const dynamic = 'force-dynamic'

const NOME_APP: Record<string, string> = { barbermeta: 'BarberMeta', tarefix: 'Tarefix', extrafix: 'Extrafix' }
const COLUNAS_ABERTOS = 'id, produto, status, empresa, nome, email, whatsapp, valor_centavos, pago_centavos, pago_em, comprado_em, criado_em, pago_metodo, pago_parcelas, forma_pagamento, simulado, detalhes, checkout_url, motivo'

/**
 * DEMÔI FIRE dentro do 2.0. Só o admin (o login de sempre ou o admin 2 dele,
 * ver lib/centralVendas/adminFire.ts). Os números são os da Central.
 */
export default async function FirePage({ searchParams }: { searchParams?: { p?: string } }) {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) redirect('/login?proximo=%2Fv2%2Ffire')
  if (!(await usuarioEhAdminFire(user))) redirect('/v2')

  const agora = new Date()
  const tf = createTarefixAdmin()
  const desde = new Date(agora.getTime() - 31 * 86_400_000).toISOString()

  const [central, abertosRaw, compras, depo] = await Promise.all([
    Promise.all([lerVendasCentral(), lerTaxas(), lerCustos(), tf.from('central_config').select('meta_mensal_centavos').eq('id', 1).maybeSingle()])
      .then(([todas, taxas, custos, cfg]) => ({ todas, taxas, custos, meta: (cfg.data?.meta_mensal_centavos as number | null) ?? null }))
      .catch((e: unknown) => (e instanceof Error ? e.message : 'Não consegui ler as vendas.')),
    tf.from('vendas').select(COLUNAS_ABERTOS).eq('status', 'pendente').gte('criado_em', desde).order('criado_em', { ascending: false }).limit(300)
      .then((r) => (r.data ?? []) as LinhaPagamento[], () => [] as LinhaPagamento[]),
    listarComprasExtrafix().catch(() => []),
    todosOsDepoimentos().catch(() => []),
  ])

  let dados: TelaFireDados | null = null
  let erro: string | null = null
  const quando: Record<string, string> = {}
  if (typeof central === 'string') erro = central
  else {
    dados = montarFire({ todas: central.todas, taxas: central.taxas, custos: central.custos, metaCentavos: central.meta, periodo: periodoFire(searchParams?.p), agora })
    for (const v of dados.aoVivo) quando[v.id] = haQuanto(v.quando, agora)
  }

  // Compras do Extrafix que esperam o admin: pagas primeiro, depois o Pix manual.
  const extrafix: ExtrafixPendente[] = compras
    .filter((c) => c.status === 'pendente' && !c.simulado)
    .map((c) => ({
      id: c.id,
      nome: (c.nome || c.payer_name || 'Sem nome').trim(),
      empresa: (c.empresa || '').trim() || '—',
      valor: ((c.pago_centavos ?? c.valor_centavos) || 0) / 100,
      pago: Boolean(c.pago_em),
      forma: c.forma_pagamento ?? 'pix',
      quando: haQuanto(c.comprado_em ?? c.criado_em, agora),
    }))
    .sort((a, b) => Number(b.pago) - Number(a.pago) || Number(a.forma === 'checkout') - Number(b.forma === 'checkout'))

  // Abriu o checkout e não pagou (o Extrafix tem a lista dele, acima).
  const listaAbertos = abertosSemPagar(abertosRaw, agora).filter((a) => !/extrafix/i.test(a.produto))
  const abertos: AbertoFire[] = listaAbertos.slice(0, 4).map((a) => ({
    id: a.id,
    nome: a.nome,
    empresa: a.empresa,
    produto: a.produto,
    valor: a.valorCentavos / 100,
    quando: a.dias === 0 ? 'hoje' : a.dias === 1 ? 'ontem' : `há ${a.dias} dias`,
    whats: a.whatsapp ? linkWhats(a.whatsapp, mensagemRecuperacao(a)) : null,
  }))

  const paraAvaliar = depo.filter((d) => d.status === 'enviado').sort((a, b) => b.forca - a.forca)
  const depoimentos: DepoimentoFire[] = paraAvaliar.slice(0, 3).map((d) => ({
    id: d.id,
    nome: d.nome,
    barbearia: d.barbearia,
    forca: d.forca,
    premio: NOME_APP[d.premio_app] ?? d.premio_app,
  }))

  return (
    <TelaFire
      dados={dados}
      erro={erro}
      extrafix={extrafix}
      abertos={abertos}
      totalAbertos={listaAbertos.length}
      depoimentos={depoimentos}
      totalDepoimentos={paraAvaliar.length}
      quandoAoVivo={quando}
    />
  )
}
