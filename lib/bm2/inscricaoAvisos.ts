'use server'

/**
 * BarberMeta 2.0 · ligar os avisos no celular a partir das telas do 2.0.
 *
 * Mesma tabela e mesmo service worker do 1.0 (push_inscricoes, /sw.js), com
 * `origem = 'bm2'`: é por isso que os avisos novos do 2.0 só chegam em quem
 * ligou por aqui. Um aparelho tem uma inscrição só; ligar pelo 2.0 também
 * continua recebendo os avisos do 1.0 de sempre.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush } from '@/lib/push/config'
import { quemEhDonoBm2 } from './servidor'
import { barbeariaTemBm2 } from './acesso'

export interface DadosAparelho { endpoint: string; p256dh: string; auth: string; userAgent?: string }
type Res = { ok: true } | { error: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

function valida(d: DadosAparelho): string | null {
  if (!d?.endpoint || !/^https:\/\//.test(d.endpoint) || d.endpoint.length > 2000) return 'Inscrição inválida.'
  if (!d.p256dh || !d.auth) return 'Inscrição incompleta.'
  return null
}

export async function chavePublicaAvisos(): Promise<{ chave: string } | { error: string }> {
  const cfg = await configPush(createAdminClient())
  return cfg ? { chave: cfg.publica } : { error: 'Os avisos ainda não estão prontos no servidor.' }
}

/** O dono (login do 2.0) liga os avisos neste aparelho. */
export async function ligarAvisosDono(d: DadosAparelho): Promise<Res> {
  const erro = valida(d)
  if (erro) return { error: erro }
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { error: quem.erro }
  const admin: Admin = createAdminClient()
  // Celular que já recebe os avisos do 1.0 pelo login de sempre: continua
  // nele (os lembretes do 1.0 não mudam) e passa a receber também os do 2.0.
  const { data: ja } = await admin.from('push_inscricoes').select('usuario_id, barbearia_id').eq('endpoint', d.endpoint).maybeSingle()
  const usuarioId = ja?.usuario_id && ja.barbearia_id === quem.barbearia.id ? ja.usuario_id : quem.userId
  const { error } = await admin.from('push_inscricoes').upsert({
    barbearia_id: quem.barbearia.id,
    usuario_id: usuarioId,
    barbeiro_id: null,
    endpoint: d.endpoint,
    p256dh: d.p256dh,
    auth: d.auth,
    user_agent: (d.userAgent ?? '').slice(0, 300) || null,
    falhas: 0,
    origem: 'bm2',
  }, { onConflict: 'endpoint' })
  if (error) {
    console.error('[bm2] erro ao ligar avisos do dono:', error)
    return { error: 'Não deu para ligar agora. Tente de novo.' }
  }
  return { ok: true }
}

/** O barbeiro liga os avisos pelo link dele (o código prova quem é). */
export async function ligarAvisosBarbeiro(codigo: string, d: DadosAparelho): Promise<Res> {
  const erro = valida(d)
  if (erro) return { error: erro }
  if (!codigo) return { error: 'Link inválido.' }
  const admin: Admin = createAdminClient()
  const { data: b } = await admin.from('barbeiros').select('id, barbearia_id, ativo').eq('link_codigo', codigo).maybeSingle()
  if (!b || !b.ativo) return { error: 'Link inválido.' }
  if (!(await barbeariaTemBm2(admin, b.barbearia_id))) return { error: 'O 2.0 não está ligado nesta barbearia.' }
  const { error } = await admin.from('push_inscricoes').upsert({
    barbearia_id: b.barbearia_id,
    usuario_id: null,
    barbeiro_id: b.id,
    endpoint: d.endpoint,
    p256dh: d.p256dh,
    auth: d.auth,
    user_agent: (d.userAgent ?? '').slice(0, 300) || null,
    falhas: 0,
    origem: 'bm2',
  }, { onConflict: 'endpoint' })
  if (error) {
    console.error('[bm2] erro ao ligar avisos do barbeiro:', error)
    return { error: 'Não deu para ligar agora. Tente de novo.' }
  }
  return { ok: true }
}

/** Este aparelho já está ligado no 2.0? (o endpoint é o segredo) */
export async function avisosLigadosAqui(endpoint: string): Promise<boolean> {
  if (!endpoint || endpoint.length > 2000) return false
  const admin: Admin = createAdminClient()
  const { data } = await admin.from('push_inscricoes').select('origem').eq('endpoint', endpoint).maybeSingle()
  return data?.origem === 'bm2'
}

/**
 * O celular não conseguiu ligar os avisos: deixa o motivo no log do servidor
 * (sem dado pessoal, só a etapa, o erro e o navegador) para dar para ver
 * por que falhou sem precisar do aparelho na mão.
 */
export async function registrarFalhaAvisos(d: { alvo?: string; etapa?: string; erro?: string; navegador?: string }): Promise<void> {
  const curto = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').slice(0, n)
  console.warn('[bm2] avisos não ligaram:', JSON.stringify({
    alvo: curto(d?.alvo, 10),
    etapa: curto(d?.etapa, 20),
    erro: curto(d?.erro, 160),
    navegador: curto(d?.navegador, 200),
  }))
}
