'use server'

/**
 * DEMÔI FIRE · ABA DEPOIMENTOS · ações do admin.
 *
 * Escolher um depoimento libera o prêmio na hora: +1 ano do app que a pessoa
 * pediu (ou o app novo por 1 ano), pela mesma função da aba Acessos, que
 * registra em admin_concessoes_log. No máximo 10 escolhidos. Um prêmio já
 * liberado não volta atrás por aqui (tirar o app é na aba Acessos).
 */

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { mudarAppAcao } from '@/app/admin/vendas/acessos/acoes'
import { NOME, VAGAS } from '@/lib/depoimentos/regras'
import { contaDoDepoimento, contarEscolhidos } from '@/lib/depoimentos/servidor'

export type RespostaDepoimento = { ok: true; aviso?: string } | { ok: false; erro: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function admin(): Promise<{ id: string } | null> {
  const { data: { user } } = await createClient().auth.getUser()
  return user && (await usuarioEhAdminFire(user)) ? { id: user.id } : null
}

async function linha(id: string) {
  const { data } = await createTarefixAdmin().from('depoimentos').select('id, user_id, status, premio_app, barbearia, nome').eq('id', id).maybeSingle()
  return data as { id: string; user_id: string; status: string; premio_app: 'barbermeta' | 'tarefix' | 'extrafix'; barbearia: string; nome: string } | null
}

function atualizar() {
  revalidatePath('/admin/vendas/depoimentos')
  revalidatePath('/v2/fire', 'layout')
}

/** Escolhe o depoimento e libera 1 ano do app que a pessoa pediu. */
export async function escolherDepoimentoAcao(id: string): Promise<RespostaDepoimento> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Pedido inválido.' }
  const d = await linha(id)
  if (!d) return { ok: false, erro: 'Depoimento não encontrado.' }
  if (d.status === 'escolhido') return { ok: true, aviso: 'Esse já estava escolhido.' }
  if ((await contarEscolhidos()) >= VAGAS) return { ok: false, erro: `As ${VAGAS} vagas já estão preenchidas.` }
  // +1 ano num app sem prazo trocaria o sem prazo por uma validade: não libera
  const { situacao } = await contaDoDepoimento(d.user_id)
  if (situacao[d.premio_app] === 'sem-prazo') return { ok: false, erro: `${d.nome} já tem o ${NOME[d.premio_app]} sem prazo. Combine outro app com a pessoa e libere pela aba Acessos.` }
  const r = await mudarAppAcao(d.user_id, d.premio_app, 'mais-um-ano', d.barbearia)
  if (!r.ok) return { ok: false, erro: `Não consegui liberar o ${NOME[d.premio_app]}: ${r.erro}` }
  if (r.aviso) return { ok: false, erro: r.aviso }
  const { error } = await createTarefixAdmin()
    .from('depoimentos')
    .update({ status: 'escolhido', premiado_em: new Date().toISOString(), premiado_por: a.id, atualizado_em: new Date().toISOString() })
    .eq('id', id)
  if (error) return { ok: false, erro: `O app foi liberado, mas não consegui marcar o depoimento: ${error.message}` }
  atualizar()
  return { ok: true }
}

/** Não escolhido (some da fila; dá para reabrir). */
export async function recusarDepoimentoAcao(id: string): Promise<RespostaDepoimento> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Pedido inválido.' }
  const { error } = await createTarefixAdmin().from('depoimentos').update({ status: 'recusado', atualizado_em: new Date().toISOString() }).eq('id', id).eq('status', 'enviado')
  if (error) return { ok: false, erro: error.message }
  atualizar()
  return { ok: true }
}

export async function reabrirDepoimentoAcao(id: string): Promise<RespostaDepoimento> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Pedido inválido.' }
  const { error } = await createTarefixAdmin().from('depoimentos').update({ status: 'enviado', atualizado_em: new Date().toISOString() }).eq('id', id).eq('status', 'recusado')
  if (error) return { ok: false, erro: error.message }
  atualizar()
  return { ok: true }
}

/** Anotação do admin (só aparece na Central). */
export async function notaDepoimentoAcao(id: string, nota: string): Promise<RespostaDepoimento> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(id)) return { ok: false, erro: 'Pedido inválido.' }
  const { error } = await createTarefixAdmin().from('depoimentos').update({ obs_admin: nota.trim().slice(0, 500) || null }).eq('id', id)
  if (error) return { ok: false, erro: error.message }
  atualizar()
  return { ok: true }
}
