'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { ORIGEM_ADMIN2 } from '@/lib/bm2/acesso'
import { lerIndicacao, donosReais, PREMIO_INDICACAO } from '@/lib/bm2/fase3'
import { mudarAppAcao } from '@/app/admin/vendas/acessos/acoes'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { ligarTurbo } from '@/lib/bm2/turboServidor'

export type EstadoAdmin2 = { ok: boolean; msg: string } | null

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** A barbearia aberta no login do admin e o WhatsApp dele (o admin 2 herda). */
async function minhaBarbearia(db: Db, adminId: string): Promise<{ barbeariaId: string; whatsapp: string | null } | null> {
  const { data } = await db.from('usuarios').select('barbearia_id, whatsapp').eq('id', adminId).maybeSingle()
  if (!data?.barbearia_id) return null
  return { barbeariaId: data.barbearia_id as string, whatsapp: (data.whatsapp as string | null) ?? null }
}

/**
 * Liga o admin 2 ao MESMO Tarefix/Extrafix do dono: vira mais um dono da
 * empresa do dono (tarefix.donos aceita vários por empresa). Assim o "Meus
 * apps" do 2.0 abre o Tarefix e o Extrafix com o login do admin 2, como no
 * 1.0. Sem Tarefix no dono, não faz nada.
 */
async function ligarTarefixAoAdmin2(db: Db, barbeariaId: string, userId: string, email: string): Promise<void> {
  const donos = await donosReais(db, barbeariaId)
  if (donos.length === 0) return
  const tf = createTarefixAdmin()
  const { data: doDono } = await tf.from('donos').select('empresa_id').in('id', donos).limit(1)
  const empresaId = (doDono?.[0] as { empresa_id?: string } | undefined)?.empresa_id
  if (!empresaId) return
  await tf.from('donos').upsert({ id: userId, empresa_id: empresaId, nome: 'Admin 2', email }, { onConflict: 'id', ignoreDuplicates: true })
}

function conferirSenha(fd: FormData): string | { erro: string } {
  const senha = String(fd.get('senha') ?? '')
  const conf = String(fd.get('confirmar') ?? '')
  if (senha.length < 8) return { erro: 'A senha precisa ter pelo menos 8 caracteres.' }
  if (senha !== conf) return { erro: 'As duas senhas não são iguais.' }
  return senha
}

/**
 * Cria o ADMIN 2: um segundo login ligado à MESMA barbearia do admin, que
 * abre no BarberMeta 2.0. A senha é digitada aqui pelo próprio admin — ela não
 * passa por mais ninguém. O login de sempre não muda.
 */
export async function criarAdmin2(_: EstadoAdmin2, fd: FormData): Promise<EstadoAdmin2> {
  const eu = await exigirAdminCentral()
  const db = createAdminClient()
  const email = String(fd.get('email') ?? '').trim().toLowerCase()
  if (!EMAIL_OK.test(email)) return { ok: false, msg: 'Digite um e-mail válido.' }
  if (email === (eu.email ?? '').trim().toLowerCase()) return { ok: false, msg: 'Use um e-mail diferente do seu login de sempre.' }
  const senha = conferirSenha(fd)
  if (typeof senha !== 'string') return { ok: false, msg: senha.erro }

  const minha = await minhaBarbearia(db, eu.id)
  if (!minha) return { ok: false, msg: 'Não achei a barbearia do seu login.' }

  const { data: ja } = await db.from('usuarios').select('id').eq('barbearia_id', minha.barbeariaId).eq('origem', ORIGEM_ADMIN2).maybeSingle()
  if (ja) return { ok: false, msg: 'O admin 2 já existe. Use "Trocar a senha" se esqueceu.' }

  const { data: criado, error: erroAuth } = await db.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome: 'Admin 2' },
    app_metadata: { bm2: true },
  })
  if (erroAuth || !criado?.user) {
    const existe = /already|registered|exists/i.test(erroAuth?.message ?? '')
    return { ok: false, msg: existe ? 'Esse e-mail já tem login. Escolha outro (por exemplo, com +admin2).' : 'Não consegui criar o login. Tente de novo.' }
  }
  const userId = criado.user.id as string

  const { error: erroUsuario } = await db.from('usuarios').insert({
    id: userId,
    barbearia_id: minha.barbeariaId,
    email,
    tipo_acesso: 'vitalicio',
    origem: ORIGEM_ADMIN2,
    senha_temporaria: false,
    senha_definida: true,
    whatsapp: minha.whatsapp,
    whatsapp_em: minha.whatsapp ? new Date().toISOString() : null,
  })
  if (erroUsuario) {
    // Sem a linha em usuarios o login não serve para nada: desfaz.
    await db.auth.admin.deleteUser(userId)
    return { ok: false, msg: 'Não consegui ligar o login à barbearia. Nada foi criado.' }
  }

  await db.from('bm2_barbearias').upsert(
    { barbearia_id: minha.barbeariaId, ativado_por: eu.id },
    { onConflict: 'barbearia_id', ignoreDuplicates: true },
  )
  // Tarefix e Extrafix do dono também no admin 2 (falhar aqui não desfaz o login).
  await ligarTarefixAoAdmin2(db, minha.barbeariaId, userId, email).catch(() => {})

  revalidatePath('/admin/vendas/bm2')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true, msg: 'Admin 2 criado. Saia do seu login e entre com o e-mail e a senha novos.' }
}

/** Troca a senha do admin 2 (para quando esquecer). */
export async function trocarSenhaAdmin2(_: EstadoAdmin2, fd: FormData): Promise<EstadoAdmin2> {
  const eu = await exigirAdminCentral()
  const db = createAdminClient()
  const senha = conferirSenha(fd)
  if (typeof senha !== 'string') return { ok: false, msg: senha.erro }
  const minha = await minhaBarbearia(db, eu.id)
  if (!minha) return { ok: false, msg: 'Não achei a barbearia do seu login.' }
  const { data: admin2 } = await db.from('usuarios').select('id').eq('barbearia_id', minha.barbeariaId).eq('origem', ORIGEM_ADMIN2).maybeSingle()
  if (!admin2) return { ok: false, msg: 'O admin 2 ainda não existe.' }
  const { error } = await db.auth.admin.updateUserById(admin2.id, { password: senha, app_metadata: { bm2: true } })
  if (error) return { ok: false, msg: 'Não consegui trocar a senha. Tente de novo.' }
  return { ok: true, msg: 'Senha trocada.' }
}

// ═══════════════════════════════════════════════════════════════════════════
// LIGAR O 2.0 PARA UM ASSINANTE (sem preço: só libera)
// ═══════════════════════════════════════════════════════════════════════════

export type RespostaBm2 = { ok: true; msg?: string } | { ok: false; erro: string }

/** Liga ou desliga a chave `bm2` do login (o resto do app_metadata fica). */
async function marcarLogin(db: Db, userId: string, ligado: boolean): Promise<boolean> {
  const { data } = await db.auth.admin.getUserById(userId)
  if (!data?.user) return false
  const meta = { ...(data.user.app_metadata ?? {}), bm2: ligado }
  const { error } = await db.auth.admin.updateUserById(userId, { app_metadata: meta })
  return !error
}

/** Logins de dono da barbearia (todos, menos o admin 2). */
async function loginsDeDono(db: Db, barbeariaId: string): Promise<{ id: string; email: string | null }[]> {
  const { data } = await db.from('usuarios').select('id, email, origem').eq('barbearia_id', barbeariaId)
  return ((data ?? []) as { id: string; email: string | null; origem: string | null }[])
    .filter((u) => u.origem !== ORIGEM_ADMIN2)
    .map((u) => ({ id: u.id, email: u.email }))
}

/**
 * Liga o 2.0 para a barbearia do e-mail informado: o login do dono passa a
 * abrir no 2.0 e os barbeiros ganham a tela /b2. A sua barbearia fica de fora
 * (o seu login continua no 1.0; para ela existe o admin 2).
 */
export async function ligarBm2(_: EstadoAdmin2, fd: FormData): Promise<EstadoAdmin2> {
  const eu = await exigirAdminCentral()
  const db = createAdminClient()
  const email = String(fd.get('email') ?? '').trim().toLowerCase()
  if (!EMAIL_OK.test(email)) return { ok: false, msg: 'Digite um e-mail válido.' }
  const { data: u } = await db.from('usuarios').select('id, barbearia_id, origem').ilike('email', email).maybeSingle()
  if (!u?.barbearia_id) return { ok: false, msg: 'Não achei uma barbearia com esse e-mail de login.' }
  if (u.origem === ORIGEM_ADMIN2) return { ok: false, msg: 'Esse e-mail é de um admin 2: ele já abre no 2.0.' }
  const minha = await minhaBarbearia(db, eu.id)
  if (minha && minha.barbeariaId === u.barbearia_id) return { ok: false, msg: 'Essa é a sua barbearia. O seu login fica no 1.0; para ela use o admin 2 acima.' }

  const { error } = await db.from('bm2_barbearias').upsert(
    { barbearia_id: u.barbearia_id, ativado_por: eu.id },
    { onConflict: 'barbearia_id', ignoreDuplicates: true },
  )
  if (error) return { ok: false, msg: 'Não consegui ligar agora. Tente de novo.' }
  // Turbo de Vendas: se o dono já tem o plano de vendas, as vendas de extras viram pontos a partir de hoje.
  await ligarTurbo(u.barbearia_id, undefined, db).catch(() => null)
  const logins = await loginsDeDono(db, u.barbearia_id)
  let marcados = 0
  for (const l of logins) if (await marcarLogin(db, l.id, true)) marcados++
  revalidatePath('/admin/vendas/bm2')
  revalidatePath('/v2/fire', 'layout')
  return {
    ok: true,
    msg: `2.0 ligado. ${marcados === 1 ? 'O login do dono abre' : `${marcados} logins abrem`} no 2.0 a partir do próximo acesso (se já estiver aberto, em até 1 hora ou saindo e entrando de novo).`,
  }
}

/** Desliga o 2.0: os logins do dono voltam ao 1.0. Se a barbearia tem admin 2, a tela /b2 continua. */
export async function desligarBm2(barbeariaId: string): Promise<RespostaBm2> {
  const eu = await exigirAdminCentral()
  const db = createAdminClient()
  if (!/^[0-9a-f-]{36}$/i.test(barbeariaId)) return { ok: false, erro: 'Pedido inválido.' }
  const logins = await loginsDeDono(db, barbeariaId)
  for (const l of logins) await marcarLogin(db, l.id, false)
  const { data: admin2 } = await db.from('usuarios').select('id').eq('barbearia_id', barbeariaId).eq('origem', ORIGEM_ADMIN2).maybeSingle()
  if (!admin2) await db.from('bm2_barbearias').delete().eq('barbearia_id', barbeariaId)
  void eu
  revalidatePath('/admin/vendas/bm2')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true, msg: admin2 ? 'Os logins do dono voltaram ao 1.0. O admin 2 continua no 2.0.' : 'Desligado. Os logins voltam ao 1.0 no próximo acesso.' }
}

// ═══════════════════════════════════════════════════════════════════════════
// INDIQUE E GANHE: dar o prêmio ao dono que indicou
// ═══════════════════════════════════════════════════════════════════════════

export async function darPremioIndicacao(barbeariaId: string, vendaId: string): Promise<RespostaBm2> {
  const eu = await exigirAdminCentral()
  const db = createAdminClient()
  if (!/^[0-9a-f-]{36}$/i.test(barbeariaId) || !/^[ve]:[0-9a-zA-Z-]{1,64}$/.test(vendaId)) return { ok: false, erro: 'Pedido inválido.' }
  const { data: barb } = await db.from('barbearias').select('nome').eq('id', barbeariaId).maybeSingle()
  const ind = await lerIndicacao(db, barbeariaId, String(barb?.nome ?? ''), false)
  const compra = ind?.compras.find((c) => c.id === vendaId)
  if (!ind || !compra) return { ok: false, erro: 'Essa compra não veio do link dessa barbearia.' }
  if (compra.premiada) return { ok: true, msg: 'Esse prêmio já foi dado.' }

  const donos = await donosReais(db, barbeariaId)
  if (donos.length === 0) return { ok: false, erro: 'Não achei o login do dono dessa barbearia.' }
  const dono = donos[0]
  const { data: u } = await db.from('usuarios').select('tipo_acesso').eq('id', dono).maybeSingle()
  // +1 ano num acesso sem prazo trocaria o sem prazo por uma validade.
  if (u?.tipo_acesso === 'vitalicio') return { ok: false, erro: 'Esse dono já tem o BarberMeta sem prazo. Combine outro prêmio com ele (por exemplo, o Tarefix pela aba Acessos).' }

  // Reserva primeiro (a chave é a venda): dois cliques não dão dois prêmios.
  const { error: eRes } = await db.from('bm2_indicacoes_premios').insert({ venda_id: vendaId, barbearia_id: barbeariaId, concedido_por: eu.id })
  if (eRes) return eRes.code === '23505' ? { ok: true, msg: 'Esse prêmio já foi dado.' } : { ok: false, erro: 'Não consegui registrar o prêmio.' }
  const r = await mudarAppAcao(dono, 'barbermeta', 'mais-um-ano', String(barb?.nome ?? ''))
  if (!r.ok || r.aviso) {
    await db.from('bm2_indicacoes_premios').delete().eq('venda_id', vendaId)
    return { ok: false, erro: `Não consegui liberar: ${r.ok ? r.aviso : r.erro}` }
  }
  revalidatePath('/admin/vendas/bm2')
  revalidatePath('/v2/fire', 'layout')
  return { ok: true, msg: `${PREMIO_INDICACAO} liberado para ${String(barb?.nome ?? 'o dono')}.` }
}
