'use server'

/**
 * DEMÔI FIRE · ABA ACESSOS · ações do admin.
 *
 * Um login vale para os 3 apps. Aqui o admin libera, renova e tira o
 * BarberMeta, o Tarefix e o Extrafix de qualquer pessoa, liga o Plus, marca
 * mentorado e gera senha nova. Toda ação confere de novo, no servidor, que
 * quem chama é o admin, e fica registrada em admin_concessoes_log.
 *
 * Tirar o BarberMeta: não existe "bloqueado" no BarberMeta, só validade. A
 * conta passa a anual cancelada com a validade 5 dias atrás (passa a carência
 * de 3 dias e bloqueia). Liberar de novo volta a vitalício (ou +1 ano). Nenhum
 * dado da barbearia é apagado.
 */

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { concederAcesso, senhaProvisoria } from '@/lib/tarefix/acessos'
import { COLUNAS_EMPRESA, COLUNAS_USUARIO } from '@/lib/centralVendas/acessos'
import {
  APPS, NOME_APP, acessoExtrafix, acessoTarefix, diaSP, fimDoDiaSP, ligado, maisUmAno,
  type App, type LinhaEmpresa, type LinhaUsuario, type Validade,
} from '@/lib/centralVendas/pessoas'

type Admin = { id: string; email: string }
export type Resposta = { ok: true; aviso?: string } | { ok: false; erro: string }
export type AcaoApp = 'sem-prazo' | 'mais-um-ano' | 'tirar'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function admin(): Promise<Admin | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || !(await usuarioEhAdminFire(user))) return null
  return { id: user.id, email: (user.email ?? '').toLowerCase() }
}

function atualizar() {
  revalidatePath('/admin/vendas', 'layout')
  revalidatePath('/v2/fire', 'layout')
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
}

async function registrar(a: Admin, d: { usuarioId: string | null; email: string; barbeariaId?: string | null; acao: 'central_app' | 'central_mentorado' | 'conceder_plus' | 'revogar_plus'; origem?: string | null; expiraEm?: string | null; detalhe: Record<string, unknown> }) {
  const { error } = await createAdminClient().from('admin_concessoes_log').insert({
    admin_id: a.id,
    admin_email: a.email,
    usuario_id: d.usuarioId,
    conta_email: d.email,
    barbearia_id: d.barbeariaId ?? null,
    acao: d.acao,
    origem: d.origem ?? null,
    expira_em: d.expiraEm ?? null,
    detalhe: d.detalhe,
  })
  if (error) console.error('[fire/acessos] log:', error.message)
}

type Conta = { id: string; email: string; nome: string | null; tarefix_only: boolean }

async function contaPorId(id: string): Promise<Conta | null> {
  const { data } = await createTarefixAdmin().rpc('central_contas').eq('id', id).maybeSingle()
  return (data as Conta | null) ?? null
}

async function contaPorEmail(email: string): Promise<Conta | null> {
  const { data } = await createTarefixAdmin().rpc('central_contas').eq('email', email).maybeSingle()
  return (data as Conta | null) ?? null
}

/** A conta passa a abrir o BarberMeta (deixa de ser "só Tarefix"). */
async function abrirBarberMeta(userId: string) {
  const db = createAdminClient()
  const { data } = await db.auth.admin.getUserById(userId)
  const meta = (data?.user?.app_metadata ?? {}) as Record<string, unknown>
  if (meta.tarefix_only === true) await db.auth.admin.updateUserById(userId, { app_metadata: { ...meta, tarefix_only: false } })
}

// ── BarberMeta ──────────────────────────────────────────────────────────────

async function linhaUsuario(userId: string): Promise<LinhaUsuario | null> {
  const { data } = await createAdminClient().from('usuarios').select(COLUNAS_USUARIO).eq('id', userId).maybeSingle()
  return (data as LinhaUsuario | null) ?? null
}

/** Cria a barbearia + a linha do BarberMeta (a pessoa cai no onboarding no 1º acesso). */
async function criarBarberMeta(conta: Conta, validade: Validade, negocio: string, senhaNova: boolean): Promise<{ ok: true } | { ok: false; erro: string }> {
  const db = createAdminClient()
  const { data: barbearia, error: e1 } = await db.from('barbearias').insert({ nome: negocio.trim().slice(0, 80) || 'Barbearia (cortesia)', onboarding_completo: false }).select('id').single()
  if (e1 || !barbearia) return { ok: false, erro: `Não consegui criar a barbearia: ${e1?.message ?? 'erro'}` }
  const ate = validade === '1-ano' ? fimDoDiaSP(maisUmAno(null, diaSP(new Date()))) : null
  const { error: e2 } = await db.from('usuarios').insert({
    id: conta.id,
    barbearia_id: barbearia.id,
    email: conta.email,
    senha_definida: true,
    // senha provisória: o BarberMeta pede a troca no primeiro acesso
    senha_temporaria: senhaNova,
    tipo_acesso: validade === '1-ano' ? 'anual' : 'vitalicio',
    status_assinatura: validade === '1-ano' ? 'ativa' : null,
    valido_ate: ate,
    origem: 'cortesia',
  })
  if (e2) {
    await db.from('barbearias').delete().eq('id', barbearia.id)
    return { ok: false, erro: `Não consegui criar o acesso ao BarberMeta: ${e2.message}` }
  }
  await abrirBarberMeta(conta.id)
  return { ok: true }
}

async function mudarBarberMeta(a: Admin, conta: Conta, acao: AcaoApp, negocio: string, senhaNova = false): Promise<Resposta> {
  const u = await linhaUsuario(conta.id)
  const db = createAdminClient()
  const hoje = diaSP(new Date())
  if (!u) {
    if (acao === 'tirar') return { ok: true, aviso: 'Essa pessoa não tem BarberMeta.' }
    const r = await criarBarberMeta(conta, acao === 'mais-um-ano' ? '1-ano' : 'sem-prazo', negocio, senhaNova)
    if (!r.ok) return r
    await registrar(a, { usuarioId: conta.id, email: conta.email, acao: 'central_app', origem: 'barbermeta', detalhe: { acao, criou_conta: true } })
    return { ok: true }
  }
  const antes = { tipo_acesso: u.tipo_acesso, status_assinatura: u.status_assinatura, valido_ate: u.valido_ate }
  let patch: Record<string, unknown>
  if (acao === 'sem-prazo') {
    patch = { tipo_acesso: 'vitalicio', status_assinatura: null }
  } else if (acao === 'mais-um-ano') {
    if (u.tipo_acesso === 'vitalicio') return { ok: true, aviso: 'O BarberMeta dessa pessoa já é vitalício.' }
    const atual = u.valido_ate ? diaSP(new Date(u.valido_ate)) : null
    patch = { tipo_acesso: u.tipo_acesso === 'mensal' ? 'mensal' : 'anual', status_assinatura: 'ativa', valido_ate: fimDoDiaSP(maisUmAno(atual, hoje)) }
  } else {
    if (conta.id === a.id) return { ok: false, erro: 'Não dá para tirar o seu próprio acesso.' }
    // vencida há 5 dias: passa a carência de 3 dias e bloqueia na hora
    patch = { tipo_acesso: u.tipo_acesso === 'mensal' ? 'mensal' : 'anual', status_assinatura: 'cancelada', valido_ate: new Date(Date.now() - 5 * 86_400_000).toISOString() }
  }
  const { error } = await db.from('usuarios').update(patch).eq('id', conta.id)
  if (error) return { ok: false, erro: `Não consegui mudar o BarberMeta: ${error.message}` }
  if (acao !== 'tirar') await abrirBarberMeta(conta.id)
  await registrar(a, {
    usuarioId: conta.id,
    email: conta.email,
    barbeariaId: u.barbearia_id,
    acao: 'central_app',
    origem: 'barbermeta',
    expiraEm: (patch.valido_ate as string | undefined) ?? null,
    detalhe: { acao, antes, depois: patch },
  })
  return { ok: true }
}

// ── Tarefix e Extrafix ──────────────────────────────────────────────────────

async function empresaDoDono(userId: string): Promise<LinhaEmpresa | null> {
  const db = createTarefixAdmin()
  const { data: dono } = await db.from('donos').select('empresa_id').eq('id', userId).maybeSingle()
  if (!dono) return null
  const { data: e } = await db.from('empresas').select(COLUNAS_EMPRESA).eq('id', dono.empresa_id).maybeSingle()
  if (!e) return null
  if (!e.matriz_id) return e as LinhaEmpresa
  // os produtos moram na principal
  const { data: principal } = await db.from('empresas').select(COLUNAS_EMPRESA).eq('id', e.matriz_id).maybeSingle()
  return ((principal ?? e) as LinhaEmpresa)
}

async function mudarTarefixOuExtrafix(a: Admin, conta: Conta, app: 'tarefix' | 'extrafix', acao: AcaoApp, negocio: string): Promise<Resposta> {
  const db = createTarefixAdmin()
  const hoje = diaSP(new Date())
  const e = await empresaDoDono(conta.id)
  const outro = app === 'tarefix' ? 'extrafix' : 'tarefix'
  if (!e) {
    if (acao === 'tirar') return { ok: true, aviso: `Essa pessoa não tem ${NOME_APP[app]}.` }
    const ate = acao === 'mais-um-ano' ? maisUmAno(null, hoje) : null
    const nome = conta.nome || conta.email.split('@')[0]
    const r = await concederAcesso(a.id, { nome, email: conta.email, empresa: negocio.trim() || `Barbearia de ${nome.split(' ')[0]}` }, app === 'tarefix' ? { tarefix: true, tarefix_ate: ate, extrafix: false, extrafix_ate: null } : { tarefix: false, tarefix_ate: null, extrafix: true, extrafix_ate: ate })
    if (!r.ok) return { ok: false, erro: r.erro }
    await registrar(a, { usuarioId: conta.id, email: conta.email, acao: 'central_app', origem: app, expiraEm: ate, detalhe: { acao, criou_empresa: r.empresa } })
    return { ok: true }
  }
  const antes = { [app]: e[app], [`${app}_ate`]: e[`${app}_ate`], ativo: e.ativo }
  let patch: Record<string, unknown>
  if (acao === 'sem-prazo') patch = { [app]: true, [`${app}_ate`]: null, ativo: true }
  else if (acao === 'mais-um-ano') patch = { [app]: true, [`${app}_ate`]: maisUmAno(e[app] ? e[`${app}_ate`] : null, hoje), ativo: true }
  else {
    if (conta.id === a.id) return { ok: false, erro: 'Não dá para tirar o seu próprio acesso.' }
    patch = { [app]: false }
    // sem nenhum dos dois, a conta fica suspensa (o dono e os links da equipe param; os dados ficam guardados)
    const outroLigado = ligado(outro === 'tarefix' ? acessoTarefix(e, hoje) : acessoExtrafix(e, hoje))
    if (!outroLigado) patch.ativo = false
  }
  const { error } = await db.from('empresas').update(patch).eq('id', e.id)
  if (error) return { ok: false, erro: `Não consegui mudar o ${NOME_APP[app]}: ${error.message}` }
  await registrar(a, { usuarioId: conta.id, email: conta.email, acao: 'central_app', origem: app, expiraEm: (patch[`${app}_ate`] as string | null | undefined) ?? null, detalhe: { acao, empresa: e.nome, antes, depois: patch } })
  return { ok: true }
}

async function mudar(a: Admin, conta: Conta, app: App, acao: AcaoApp, negocio: string, senhaNova = false): Promise<Resposta> {
  return app === 'barbermeta' ? mudarBarberMeta(a, conta, acao, negocio, senhaNova) : mudarTarefixOuExtrafix(a, conta, app, acao, negocio)
}

/** Liberar sem prazo, dar +1 ano ou tirar um app de uma pessoa. */
export async function mudarAppAcao(userId: string, app: App, acao: AcaoApp, negocio = ''): Promise<Resposta> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(userId) || !APPS.includes(app) || !['sem-prazo', 'mais-um-ano', 'tirar'].includes(acao)) return { ok: false, erro: 'Pedido inválido.' }
  const conta = await contaPorId(userId)
  if (!conta) return { ok: false, erro: 'Conta não encontrada.' }
  const r = await mudar(a, conta, app, acao, negocio)
  atualizar()
  return r
}

// ── conceder (pessoa nova ou que já tem conta) ──────────────────────────────

export type ResultadoConceder =
  | { ok: true; email: string; nome: string; senha: string | null; jaTinhaConta: boolean; apps: App[]; avisos: string[] }
  | { ok: false; erro: string }

export async function concederAcao(d: { nome: string; email: string; negocio: string; apps: App[]; validade: Validade; mentorado: boolean }): Promise<ResultadoConceder> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  const nome = d.nome.trim().slice(0, 80)
  const email = d.email.trim().toLowerCase()
  const negocio = d.negocio.trim().slice(0, 80)
  const apps = APPS.filter((x) => d.apps.includes(x))
  if (!nome) return { ok: false, erro: 'Preencha o nome.' }
  if (!EMAIL.test(email)) return { ok: false, erro: 'E-mail inválido.' }
  if (!apps.length) return { ok: false, erro: 'Escolha pelo menos um app.' }
  if ((apps.includes('tarefix') || apps.includes('extrafix')) && !negocio) return { ok: false, erro: 'Preencha o nome da barbearia (o Tarefix e o Extrafix precisam).' }
  const validade: Validade = d.validade === '1-ano' ? '1-ano' : 'sem-prazo'

  let conta = await contaPorEmail(email)
  const jaTinhaConta = Boolean(conta)
  let senha: string | null = null
  if (!conta) {
    senha = senhaProvisoria()
    const { data, error } = await createAdminClient().auth.admin.createUser({
      email,
      password: senha,
      email_confirm: true,
      user_metadata: { nome },
      // sem o BarberMeta, a conta nasce "só Tarefix" (o BarberMeta manda de volta para o Tarefix)
      app_metadata: { tarefix_only: !apps.includes('barbermeta') },
    })
    if (error || !data.user) return { ok: false, erro: `Não consegui criar a conta: ${error?.message ?? 'erro desconhecido'}` }
    conta = { id: data.user.id, email, nome, tarefix_only: !apps.includes('barbermeta') }
  } else if (!conta.nome) {
    conta = { ...conta, nome }
  }

  const acao: AcaoApp = validade === '1-ano' ? 'mais-um-ano' : 'sem-prazo'
  const avisos: string[] = []
  // Tarefix e Extrafix juntos numa empresa só: o primeiro cria, o segundo liga
  for (const app of apps) {
    const r = await mudar(a, conta, app, acao, negocio, Boolean(senha))
    if (!r.ok) {
      atualizar()
      return { ok: false, erro: `${NOME_APP[app]}: ${r.erro}` }
    }
    if (r.aviso) avisos.push(r.aviso)
  }
  if (d.mentorado) await gravarMarca(a, email, conta.id, { mentorado: true })
  atualizar()
  return { ok: true, email, nome, senha, jaTinhaConta, apps, avisos }
}

// ── Plus, mentorado, anotação e senha ───────────────────────────────────────

/** Liga ou desliga os módulos Plus do BarberMeta (Financeiro, Feedback, Brindoleta, chat), sem prazo. */
export async function plusAcao(userId: string, ligar: boolean): Promise<Resposta> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  if (!UUID.test(userId)) return { ok: false, erro: 'Pedido inválido.' }
  const u = await linhaUsuario(userId)
  if (!u) return { ok: false, erro: 'Essa pessoa não tem BarberMeta. Libere o BarberMeta primeiro.' }
  const { data: marca } = await createTarefixAdmin().from('central_pessoas').select('mentorado').eq('email', u.email.toLowerCase()).maybeSingle()
  const origem = marca?.mentorado ? 'mentoria' : 'manual'
  const patch = ligar
    ? { plus_manual: true, plus_manual_ate: null, plus_manual_origem: origem, plus_manual_por: a.id, plus_manual_em: new Date().toISOString() }
    : { plus_manual: false, plus_manual_ate: null, plus_manual_origem: null, plus_manual_por: null, plus_manual_em: null }
  const { error } = await createAdminClient().from('usuarios').update(patch).eq('id', userId)
  if (error) return { ok: false, erro: `Não consegui mudar o Plus: ${error.message}` }
  await registrar(a, { usuarioId: userId, email: u.email, barbeariaId: u.barbearia_id, acao: ligar ? 'conceder_plus' : 'revogar_plus', origem: ligar ? origem : u.plus_manual ? 'manual' : null, detalhe: { pela: 'demoi-fire', tinha: u.plus_manual === true } })
  atualizar()
  return { ok: true }
}

async function gravarMarca(a: Admin, email: string, usuarioId: string | null, m: { mentorado?: boolean; nota?: string | null }) {
  const db = createTarefixAdmin()
  const { data: atual } = await db.from('central_pessoas').select('mentorado, nota').eq('email', email).maybeSingle()
  const linha = { email, mentorado: m.mentorado ?? atual?.mentorado ?? false, nota: m.nota !== undefined ? m.nota : atual?.nota ?? null, atualizado_em: new Date().toISOString() }
  const { error } = await db.from('central_pessoas').upsert(linha, { onConflict: 'email' })
  if (error) throw new Error(error.message)
  if (m.mentorado !== undefined && m.mentorado !== (atual?.mentorado ?? false)) {
    await registrar(a, { usuarioId, email, acao: 'central_mentorado', detalhe: { mentorado: m.mentorado } })
  }
}

export async function mentoradoAcao(userId: string, mentorado: boolean): Promise<Resposta> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  const conta = UUID.test(userId) ? await contaPorId(userId) : null
  if (!conta) return { ok: false, erro: 'Conta não encontrada.' }
  try {
    await gravarMarca(a, conta.email, conta.id, { mentorado })
  } catch (e) {
    return { ok: false, erro: `Não consegui salvar: ${(e as Error).message}` }
  }
  atualizar()
  return { ok: true }
}

export async function notaAcao(userId: string, nota: string): Promise<Resposta> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  const conta = UUID.test(userId) ? await contaPorId(userId) : null
  if (!conta) return { ok: false, erro: 'Conta não encontrada.' }
  try {
    await gravarMarca(a, conta.email, conta.id, { nota: nota.trim().slice(0, 500) || null })
  } catch (e) {
    return { ok: false, erro: `Não consegui salvar: ${(e as Error).message}` }
  }
  atualizar()
  return { ok: true }
}

/** Gera uma senha provisória nova (quem esqueceu a senha). O BarberMeta pede a troca no 1º acesso. */
export async function novaSenhaAcao(userId: string): Promise<{ ok: true; senha: string; email: string; nome: string } | { ok: false; erro: string }> {
  const a = await admin()
  if (!a) return { ok: false, erro: 'Sem permissão.' }
  const conta = UUID.test(userId) ? await contaPorId(userId) : null
  if (!conta) return { ok: false, erro: 'Conta não encontrada.' }
  if (conta.id === a.id) return { ok: false, erro: 'A sua senha você troca no seu perfil.' }
  const senha = senhaProvisoria()
  const db = createAdminClient()
  const { error } = await db.auth.admin.updateUserById(conta.id, { password: senha })
  if (error) return { ok: false, erro: `Não consegui trocar a senha: ${error.message}` }
  await db.from('usuarios').update({ senha_temporaria: true }).eq('id', conta.id)
  await registrar(a, { usuarioId: conta.id, email: conta.email, acao: 'central_app', origem: 'senha', detalhe: { acao: 'nova-senha' } })
  return { ok: true, senha, email: conta.email, nome: conta.nome || conta.email.split('@')[0] }
}
