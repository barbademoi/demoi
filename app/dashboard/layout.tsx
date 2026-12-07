import { redirect } from 'next/navigation'
import { verificarAssinatura } from '@/lib/assinatura/verificar'
import { createAdminClient } from '@/lib/supabase/admin'
import { unidadeAbertaVencidaBM } from '@/lib/unidadesBM/servidor'

// A trava lê a sessão a cada request — nada aqui pode ser estático, senão o
// acesso ficaria congelado no build.
export const dynamic = 'force-dynamic'

// Aplica o tema legível (bm-theme) a TODO o painel do dono sob /dashboard/*
// (campanha, metas, lançamentos, relatórios, feedback-cliente, conduta…),
// herdando exatamente os mesmos tokens da dashboard.
//
// É TAMBÉM a trava da assinatura: um ponto só, valendo pra todas as telas do
// dono, em vez de repetir a checagem em cada página e esquecer de uma.
// VITALÍCIO nunca é barrado aqui — avaliarAcesso devolve 'vitalicio' e sai.
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const acesso = await verificarAssinatura()
  if (!acesso.liberado) redirect('/assinatura')

  // WhatsApp obrigatório. Fica DEPOIS da assinatura porque quem está sem
  // acesso tem outro assunto a resolver antes — mandar pro cadastro de
  // telefone alguém que nem entra no sistema seria pedir dado por nada.
  //
  // A trava mora aqui, e não no middleware, por dois motivos: o middleware
  // roda no Edge e teria de consultar o banco a cada requisição (foi o que
  // derrubou o site em 24/11), e aqui a resposta já vem de graça na consulta
  // que o `verificarAssinatura` faz de qualquer jeito.
  if (acesso.whatsappPendente) redirect('/whatsapp')

  // Unidade extra vencida (R$ 67/ano): o painel DELA tranca e o dono vai para
  // /unidades renovar ou entrar em outra. A principal segue o acesso da conta
  // e nunca cai aqui; conta sem unidade nenhuma não tem linha e nem consulta
  // nada além de uma leitura pela chave. Erro de leitura não tranca.
  if (acesso.userId && acesso.barbeariaId) {
    const vencida = await unidadeAbertaVencidaBM(createAdminClient(), acesso.userId, acesso.barbeariaId)
    if (vencida) redirect('/unidades?vencida=1')
  }

  return <div className="bm-theme min-h-screen">{children}</div>
}
