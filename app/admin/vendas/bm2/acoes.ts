'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { ORIGEM_ADMIN2 } from '@/lib/bm2/acesso'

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

  revalidatePath('/admin/vendas/bm2')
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
