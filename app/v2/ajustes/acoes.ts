'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  salvarIdentidadeConfig,
  salvarOperacaoConfig,
  adicionarBarbeiroConfig,
  atualizarDiasBarbeiroConfig,
  desativarBarbeiroConfig,
  reativarBarbeiroConfig,
} from '@/app/configuracoes/actions'
import { trocarSenha } from '@/app/configuracoes/senha/actions'
import { marcarPasso } from '@/app/v2/comecar/acoes'

/*
 * As Configurações do 2.0 gravam pelas MESMAS funções do painel de sempre
 * (app/configuracoes/actions.ts): as regras, a validação e o que é gravado
 * ficam num lugar só. Aqui só se acrescenta o que é do 2.0 (atualizar as
 * telas /v2 e marcar o passo da operação como conferido).
 */

type Res = { ok: true } | { error: string }

function atualizarTelas() {
  revalidatePath('/v2', 'layout')
  revalidatePath('/b2/[codigo]', 'layout')
}

function resposta(r: unknown): Res {
  const x = r as { ok?: boolean; error?: string } | null | undefined
  if (x?.error) return { error: x.error }
  return { ok: true }
}

export async function salvarBarbeariaV2(fd: FormData): Promise<Res> {
  const r = resposta(await salvarIdentidadeConfig(fd))
  if ('ok' in r) atualizarTelas()
  return r
}

export async function salvarOperacaoV2(fd: FormData): Promise<Res> {
  const r = resposta(await salvarOperacaoConfig(fd))
  if ('ok' in r) {
    // Salvou a operação pelo 2.0: o passo "dias que a barbearia abre" está conferido.
    await marcarPasso('operacao', true).catch(() => null)
    atualizarTelas()
  }
  return r
}

export async function adicionarBarbeiroV2(fd: FormData): Promise<Res> {
  const r = resposta(await adicionarBarbeiroConfig(fd))
  if ('ok' in r) atualizarTelas()
  return r
}

export async function diasBarbeiroV2(id: string, dias: string): Promise<Res> {
  const r = resposta(await atualizarDiasBarbeiroConfig(id, dias))
  if ('ok' in r) atualizarTelas()
  return r
}

export async function ativoBarbeiroV2(id: string, ativo: boolean): Promise<Res> {
  const r = resposta(ativo ? await reativarBarbeiroConfig(id) : await desativarBarbeiroConfig(id))
  if ('ok' in r) atualizarTelas()
  return r
}

/** Nome e foto de um profissional desta barbearia. */
export async function editarBarbeiroV2(id: string, nome: string, fotoUrl: string | null): Promise<Res> {
  const n = String(nome ?? '').trim().slice(0, 60)
  if (!n) return { error: 'O nome não pode ficar vazio.' }
  const foto = fotoUrl && /^https:\/\//.test(fotoUrl) ? fotoUrl.slice(0, 500) : null
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Entre de novo.' }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any
  const { data: usuario } = await db.from('usuarios').select('barbearia_id').eq('id', user.id).maybeSingle()
  if (!usuario?.barbearia_id) return { error: 'Barbearia não encontrada.' }
  const { error } = await db.from('barbeiros').update({ nome: n, foto_url: foto }).eq('id', id).eq('barbearia_id', usuario.barbearia_id)
  if (error) return { error: 'Não deu para salvar agora.' }
  revalidatePath('/dashboard')
  atualizarTelas()
  return { ok: true }
}

export async function trocarSenhaV2(fd: FormData): Promise<Res> {
  return resposta(await trocarSenha(fd))
}
