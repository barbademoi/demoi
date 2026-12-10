'use server'

/**
 * Demôi Fire · ligar, testar e desligar os avisos deste aparelho.
 *
 * A inscrição vai para tarefix.fire_inscricoes, separada das inscrições do
 * BarberMeta (dono) e do Tarefix. Só o admin inscreve.
 */

import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush } from '@/lib/push/config'
import { avisarFire } from '@/lib/centralVendas/avisoFire'

type Resposta = { ok: true; entregue?: boolean } | { ok: false; erro: string }

async function adminLogado(): Promise<string | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user && (await usuarioEhAdminFire(user)) ? user.id : null
}

function endpointValido(e: unknown): e is string {
  return typeof e === 'string' && /^https:\/\//.test(e) && e.length <= 2000
}

export async function chaveDoFire(): Promise<{ chave: string } | { erro: string }> {
  if (!(await adminLogado())) return { erro: 'Sem acesso.' }
  const cfg = await configPush(createAdminClient())
  if (!cfg) return { erro: 'Os avisos ainda não estão prontos no servidor.' }
  return { chave: cfg.publica }
}

export async function inscreverFire(d: { endpoint: string; p256dh: string; auth: string; userAgent?: string }): Promise<Resposta> {
  const userId = await adminLogado()
  if (!userId) return { ok: false, erro: 'Sem acesso.' }
  if (!endpointValido(d?.endpoint) || !d.p256dh || !d.auth || d.p256dh.length > 300 || d.auth.length > 100) {
    return { ok: false, erro: 'Inscrição inválida.' }
  }
  const { error } = await createTarefixAdmin().from('fire_inscricoes').upsert({
    user_id: userId,
    endpoint: d.endpoint,
    p256dh: d.p256dh,
    auth: d.auth,
    user_agent: (d.userAgent ?? '').slice(0, 300) || null,
    falhas: 0,
  }, { onConflict: 'endpoint' })
  if (error) {
    console.error('[fire] inscrever:', error.message)
    return { ok: false, erro: 'Não consegui salvar. Tente de novo.' }
  }
  const r = await avisarFire({
    titulo: '🔥 Avisos ligados no Demôi Fire',
    corpo: 'Cada venda, reembolso, Pix para aprovar e o fechamento das 8h chegam aqui, e só aqui.',
    url: '/admin/vendas',
    tag: 'fire-teste',
  }, { endpoint: d.endpoint })
  return { ok: true, entregue: r.entregues > 0 }
}

export async function testarFire(endpoint: string): Promise<Resposta> {
  if (!(await adminLogado())) return { ok: false, erro: 'Sem acesso.' }
  if (!endpointValido(endpoint)) return { ok: false, erro: 'Inscrição inválida.' }
  const r = await avisarFire({
    titulo: '🔥 Teste do Demôi Fire',
    corpo: 'Chegou certinho. As vendas aparecem assim.',
    url: '/admin/vendas',
    tag: 'fire-teste',
  }, { endpoint })
  if (!r.inscritos) return { ok: false, erro: 'Este aparelho não está na lista. Toque em Ligar avisos de novo.' }
  return { ok: true, entregue: r.entregues > 0 }
}

export async function desligarFire(endpoint: string): Promise<Resposta> {
  if (!(await adminLogado())) return { ok: false, erro: 'Sem acesso.' }
  if (!endpointValido(endpoint)) return { ok: false, erro: 'Inscrição inválida.' }
  await createTarefixAdmin().from('fire_inscricoes').delete().eq('endpoint', endpoint)
  return { ok: true }
}
