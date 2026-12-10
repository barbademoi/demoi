'use server'

/**
 * DEPOIMENTO PREMIADO · ações de quem escreve (qualquer conta logada nos 3
 * apps). Grava com a chave de serviço, sempre pelo id da sessão: ninguém
 * escreve no nome de outro. Dá para editar enquanto não foi avaliado.
 * Cada envio avisa o admin no Demôi Fire.
 */

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avisarFire, ICONE_FIRE } from '@/lib/centralVendas/avisoFire'
import { APPS_DEPOIMENTO, NOME, campanhaAberta, validarDepoimento, type AppDepoimento, type EntradaDepoimento } from './regras'
import { contaDoDepoimento, contarEscolhidos, meuDepoimento } from './servidor'

export type RespostaEnvio = { ok: true; novo: boolean } | { ok: false; erro: string }

export async function enviarDepoimentoAcao(entrada: Partial<EntradaDepoimento>, origem: AppDepoimento): Promise<RespostaEnvio> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { ok: false, erro: 'Sua sessão expirou. Entre de novo para enviar.' }
  const [atual, escolhidos, conta] = await Promise.all([meuDepoimento(user.id), contarEscolhidos(), contaDoDepoimento(user.id)])
  if (atual && atual.status !== 'enviado') return { ok: false, erro: 'Seu depoimento já foi avaliado e não pode mais ser mudado.' }
  if (!campanhaAberta(escolhidos)) return { ok: false, erro: 'As 10 vagas já foram preenchidas. Obrigado por querer participar!' }
  const v = validarDepoimento(entrada, conta.situacao)
  if (!v.ok) return v
  const linha = {
    ...v.d,
    user_id: user.id,
    email: (user.email ?? '').toLowerCase().slice(0, 200),
    app_origem: APPS_DEPOIMENTO.includes(origem) ? origem : 'barbermeta',
    atualizado_em: new Date().toISOString(),
  }
  const db = createTarefixAdmin()
  const { error } = atual
    ? await db.from('depoimentos').update(linha).eq('id', atual.id).eq('status', 'enviado')
    : await db.from('depoimentos').insert(linha)
  if (error) {
    console.error('[depoimento] gravar:', error.message)
    return { ok: false, erro: 'Não consegui salvar agora. Tente de novo em instantes.' }
  }
  // aviso no Demôi Fire (sem bloquear quem enviou)
  try {
    await avisarFire({
      titulo: atual ? `✍️ Depoimento editado · força ${v.d.forca}` : `✍️ Depoimento novo · força ${v.d.forca}`,
      corpo: `${v.d.nome} (${v.d.barbearia}, ${v.d.cidade}) quer ${NOME[v.d.premio_app]}. ${v.d.resultado.slice(0, 90)}${v.d.resultado.length > 90 ? '…' : ''}`,
      url: '/admin/vendas/depoimentos',
      tag: `depoimento-${user.id}`,
      icone: ICONE_FIRE,
    })
  } catch (e) {
    console.error('[depoimento] aviso fire:', (e as Error).message)
  }
  revalidatePath('/admin/vendas/depoimentos')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true, novo: !atual }
}

/** Para o popup: já enviou? a campanha ainda está aberta? */
export async function estadoDepoimentoAcao(): Promise<{ logado: boolean; enviado: boolean; aberto: boolean }> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user) return { logado: false, enviado: false, aberto: false }
  const [meu, escolhidos] = await Promise.all([meuDepoimento(user.id), contarEscolhidos()])
  return { logado: true, enviado: Boolean(meu), aberto: campanhaAberta(escolhidos) }
}
