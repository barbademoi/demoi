'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizarWhatsapp } from '@/lib/whatsapp'

/**
 * Grava o WhatsApp do dono.
 *
 * Valida de novo aqui, mesmo a tela já tendo validado: o que vem do navegador
 * nunca é prova de nada, e quem mandar um POST direto encontra a mesma régua.
 *
 * ── POR QUE service_role, E NÃO O CLIENTE DO USUÁRIO ────────────────────────
 * `public.usuarios` tem UMA policy e ela é de SELECT. Não existe policy de
 * UPDATE — e um UPDATE barrado pela RLS não devolve erro no PostgREST, só
 * altera zero linhas. Foi exatamente isso que prendeu os donos na tela: a
 * action achava que tinha gravado, mandava pro dashboard, o layout via o
 * campo vazio e devolvia pra cá. Laço sem mensagem nenhuma.
 *
 * A saída NÃO é criar uma policy de UPDATE em `usuarios`. A RLS do Postgres
 * não restringe coluna, então uma policy dessas deixaria o próprio dono
 * escrever em `tipo_acesso` e `valido_ate` — ou seja, se dar acesso vitalício
 * pelo navegador. O certo é o servidor escrever, com a identidade já provada
 * pela sessão e o filtro preso ao id de quem está logado.
 *
 * ── E A GRAVAÇÃO É CONFERIDA ────────────────────────────────────────────────
 * O `.select('id')` existe pra que "nenhuma linha afetada" volte como ERRO
 * visível em vez de virar redirect pra um laço. A causa do problema não foi
 * só a RLS: foi a gravação silenciosa poder passar por sucesso.
 */

export type Resposta = { erro: string } | never

export async function salvarWhatsapp(bruto: string): Promise<Resposta> {
  const checado = normalizarWhatsapp(bruto)
  if (!checado.ok) return { erro: checado.recado }

  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const { data, error } = await admin
    .from('usuarios')
    .update({ whatsapp: checado.numero, whatsapp_em: new Date().toISOString() })
    .eq('id', user.id)
    .select('id')

  if (error) {
    console.error('[whatsapp] não deu pra gravar:', error)
    return { erro: 'Não deu pra salvar agora. Tente de novo em instantes.' }
  }
  if (!Array.isArray(data) || data.length === 0) {
    // Linha não encontrada. Sem isto a pessoa voltaria pra esta mesma tela
    // sem entender nada, que é como o defeito original se manifestava.
    console.error('[whatsapp] update não afetou nenhuma linha para', user.id)
    return { erro: 'Não encontramos sua conta pra salvar o número. Fale com o suporte.' }
  }

  redirect('/dashboard')
}
