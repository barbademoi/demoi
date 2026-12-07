import type { Metadata } from 'next'
import '@/app/tarefix/tarefix.css'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { lerVendasCentral } from '@/lib/centralVendas/dados'
import type { LinhaPagamento } from '@/lib/centralVendas/pagamentos'
import type { VendaCentral } from '@/lib/centralVendas/regras'
import { listarComprasExtrafix } from '@/lib/tarefix/extrafixCompra'
import { listarVendas } from '@/lib/tarefixModulo/vendas'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import type { CompraTela } from './ComprasExtrafix'
import PagamentosPagina from './PagamentosPagina'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Pagamentos' }

const COLUNAS = 'id, produto, status, empresa, nome, email, whatsapp, valor_centavos, pago_centavos, pago_em, comprado_em, criado_em, pago_metodo, pago_parcelas, forma_pagamento, simulado, detalhes, checkout_url, motivo'

export default async function PagamentosPage() {
  await exigirAdminCentral()
  const agora = new Date()
  const db = createTarefixAdmin()
  const [{ data: linhas }, compras, { data: cfg }, vendasSite, central] = await Promise.all([
    db.from('vendas').select(COLUNAS).order('criado_em', { ascending: false }).limit(2000),
    listarComprasExtrafix(),
    db.from('extrafix_config').select('*').eq('id', 1).maybeSingle(),
    listarVendas(),
    lerVendasCentral().catch((): VendaCentral[] => []),
  ])
  const todas = (linhas ?? []) as LinhaPagamento[]
  const tela: CompraTela[] = compras.map((c) => ({
    id: c.id,
    nome: c.nome,
    email: c.email,
    whatsapp: c.whatsapp,
    empresa: c.empresa,
    payer_name: c.payer_name,
    status: c.status,
    valor_centavos: c.valor_centavos,
    barbeiros: c.barbeiros,
    quando: c.comprado_em ?? c.criado_em,
    aprovadoEm: c.revisado_em,
    implantacao: c.implantacao,
    simulado: c.simulado,
    origem: c.origem,
    forma: c.forma_pagamento,
    checkoutUrl: c.checkout_url,
    liberadaAuto: c.liberada_auto,
    emailAcesso: { em: c.email_acesso_em, erro: c.email_acesso_erro },
    pago: c.pago_em ? { em: c.pago_em, centavos: c.pago_centavos, metodo: c.pago_metodo, parcelas: c.pago_parcelas, comprovante: c.comprovante_url } : null,
  }))

  return (
    <PagamentosPagina
      todas={todas}
      central={central}
      tela={tela}
      config={{
        video: cfg?.video_implantacao ?? '',
        pix_chave: cfg?.pix_chave ?? '',
        pix_nome: cfg?.pix_nome ?? '',
        pix_cidade: cfg?.pix_cidade ?? '',
        link_cartao: cfg?.link_cartao ?? '',
        infinitepay_tag: cfg?.infinitepay_tag ?? '',
      }}
      erroCheckout={cfg?.checkout_erro && cfg?.checkout_erro_em ? { texto: cfg.checkout_erro as string, em: cfg.checkout_erro_em as string } : null}
      vendasSite={vendasSite}
      agora={agora}
    />
  )
}
