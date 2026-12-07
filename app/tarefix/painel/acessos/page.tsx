import { notFound } from 'next/navigation'
import { exigirDono } from '@/lib/tarefix/dono'
import { ehAdmin, listarAcessos } from '@/lib/tarefix/acessos'
import { listarComprasExtrafix } from '@/lib/tarefix/extrafixCompra'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { Titulo } from '@/components/tarefix/ui'
import { GerenciarAcessos } from './GerenciarAcessos'
import { ComprasExtrafix, type CompraTela } from './ComprasExtrafix'

export const metadata = { title: 'Acessos' }

export default async function Acessos() {
  const { userId, unidades } = await exigirDono()
  if (!(await ehAdmin(userId))) notFound()
  const [lista, compras, { data: cfg }] = await Promise.all([
    listarAcessos(unidades.map((u) => u.id)),
    listarComprasExtrafix(),
    createTarefixAdmin().from('extrafix_config').select('*').eq('id', 1).maybeSingle(),
  ])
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
    <>
      <Titulo>Acessos</Titulo>
      <ComprasExtrafix
        compras={tela}
        config={{
          video: cfg?.video_implantacao ?? '',
          pix_chave: cfg?.pix_chave ?? '',
          pix_nome: cfg?.pix_nome ?? '',
          pix_cidade: cfg?.pix_cidade ?? '',
          link_cartao: cfg?.link_cartao ?? '',
          infinitepay_tag: cfg?.infinitepay_tag ?? '',
        }}
        erroCheckout={cfg?.checkout_erro && cfg?.checkout_erro_em ? { texto: cfg.checkout_erro as string, em: cfg.checkout_erro_em as string } : null}
      />
      <h2 className="mb-2 text-xl font-extrabold">Acessos de mentorados</h2>
      <p className="mb-5 text-tf-suave">
        Cada mentorado ganha a própria empresa no Tarefix: vê só a equipe e os dados dele. O <b>EXTRAFIX</b> (plano de vendas) só abre para quem você liberar aqui; para os outros aparece com cadeado e o aviso “em breve”.
      </p>
      <GerenciarAcessos lista={lista} />
    </>
  )
}
