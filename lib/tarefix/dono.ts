import { porRequisicao } from '@/lib/tarefix/porRequisicao'
import { redirect } from 'next/navigation'
import { createTarefixServer, unidadeDoCookie } from '@/lib/tarefix/supabase/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import type { Dono, Empresa } from '@/lib/tarefix/tipos'

export type Unidade = { id: string; nome: string }

export type SessaoDono = {
  db: ReturnType<typeof createTarefixServer>
  userId: string
  dono: Dono
  /** A empresa aberta neste aparelho: a principal ou uma das unidades. */
  empresa: Empresa
  /** A empresa principal do dono (donos.empresa_id): compra, Meu dia e avisos ficam nela. */
  principalId: string
  /** Principal primeiro, depois as unidades na ordem em que foram criadas. */
  unidades: Unidade[]
}

/** O dono tem mais de uma barbearia (principal + unidades)? */
export const temUnidades = (s: Pick<SessaoDono, 'unidades'>) => s.unidades.length > 1
/** A empresa aberta é uma unidade (não a principal)? */
export const ehUnidade = (s: Pick<SessaoDono, 'empresa' | 'principalId'>) => s.empresa.id !== s.principalId

/** Principal + unidades do dono (service role, filtrado pela principal dele). */
export async function listarUnidades(principalId: string, db = createTarefixAdmin()): Promise<(Unidade & { ativo: boolean })[]> {
  const com = await db.from('empresas').select('id, nome, ativo, matriz_id, criado_em').or(`id.eq.${principalId},matriz_id.eq.${principalId}`).order('criado_em')
  // banco ainda sem a coluna matriz_id (migração 038): só a principal
  const data = com.error ? (await db.from('empresas').select('id, nome, ativo, criado_em').eq('id', principalId)).data : com.data
  const lista = ((data ?? []) as { id: string; nome: string; ativo: boolean | null; matriz_id?: string | null }[]).map((e) => ({
    id: e.id,
    nome: e.nome,
    ativo: e.ativo !== false,
    principal: !e.matriz_id,
  }))
  return [...lista.filter((e) => e.principal), ...lista.filter((e) => !e.principal)].map(({ id, nome, ativo }) => ({ id, nome, ativo }))
}

/**
 * Sessão do dono (Supabase Auth — a mesma do BarberMeta) com cadastro em tarefix.donos.
 * Retorna o cliente com RLS: tudo que ele lê/grava fica restrito à empresa do dono.
 */
/** Memorizada por requisição: o menu e a página não repetem as mesmas consultas. */
export const sessaoDono = porRequisicao(sessaoDonoSemCache)

async function sessaoDonoSemCache(): Promise<SessaoDono | 'sem-login' | 'sem-acesso' | 'suspenso'> {
  const db = createTarefixServer()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return 'sem-login'
  const { data: dono } = await db.from('donos').select('*').eq('id', user.id).maybeSingle()
  if (!dono) return 'sem-acesso'
  const principalId = dono.empresa_id as string
  const lista = await listarUnidades(principalId)
  const principal = lista.find((u) => u.id === principalId)
  if (!principal) return 'sem-acesso'
  if (!principal.ativo) return 'suspenso' // acesso suspenso pelo admin (as unidades seguem a principal)

  // Unidade aberta neste aparelho. Quem decide é o banco (minha_empresa() com o
  // cabeçalho): se ele não reconhecer a unidade, fica na principal — nunca mistura.
  let abertaId = principalId
  const pedida = unidadeDoCookie()
  if (pedida && pedida !== principalId && lista.some((u) => u.id === pedida)) {
    const { data: doBanco } = await db.rpc('minha_empresa')
    if (doBanco === pedida) abertaId = pedida
  }
  const { data: empresa } = await db.from('empresas').select('*').eq('id', abertaId).maybeSingle()
  if (!empresa) return 'sem-acesso'
  return {
    db,
    userId: user.id,
    dono: dono as Dono,
    empresa: empresa as Empresa,
    principalId,
    unidades: lista.map(({ id, nome }) => ({ id, nome })),
  }
}

/** Para páginas do painel. Sem login → /tarefix/entrar. Sem cadastro de dono → /tarefix/sem-acesso. */
export async function exigirDono(): Promise<SessaoDono> {
  const s = await sessaoDono()
  if (s === 'sem-login') redirect('/tarefix/entrar')
  if (s === 'sem-acesso') redirect('/tarefix/sem-acesso')
  if (s === 'suspenso') redirect('/tarefix/sem-acesso?motivo=suspenso')
  return s
}

export type Resultado = { ok: true } | { ok: false; erro: string }

/** Para server actions: devolve a sessão ou um erro amigável (sem redirect). */
export async function donoOuErro(): Promise<SessaoDono | { ok: false; erro: string }> {
  const s = await sessaoDono()
  if (s === 'sem-login') return { ok: false, erro: 'Sua sessão expirou. Entre de novo.' }
  if (s === 'sem-acesso') return { ok: false, erro: 'Sem acesso.' }
  if (s === 'suspenso') return { ok: false, erro: 'Seu acesso está suspenso.' }
  return s
}

/** Traduz erros do Postgres/Supabase para algo legível. */
export function mensagemErro(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return 'Erro desconhecido.'
  if (e.code === 'P0001' && e.message) return e.message // nossos raise exception (ex.: mês fechado)
  if (e.code === '23505') return 'Já existe um registro igual.'
  if (e.code === '42501') return 'Sem permissão para isso.'
  return e.message || 'Erro desconhecido.'
}

export function falha(e: { message?: string; code?: string } | null | undefined): Resultado {
  return { ok: false, erro: mensagemErro(e) }
}
