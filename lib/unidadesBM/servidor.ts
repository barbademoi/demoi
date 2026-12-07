/**
 * UNIDADES DO BARBERMETA · o lado do banco.
 *
 * Tudo aqui usa o cliente de serviço (passa por cima do RLS), então CADA
 * função confere sozinha que a barbearia é do dono antes de mexer. Quem chama
 * (a tela, a compra, o admin) não precisa repetir a conferência.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { hojeSP } from '@/lib/tarefix/datas'
import {
  LIMITE_UNIDADES_BM,
  montarUnidadesBM,
  unidadeBMVencida,
  validadeDaUnidade,
  validarNomeUnidade,
  type LinhaUnidadeBM,
  type OrigemUnidadeBM,
  type UnidadeBM,
} from './regras'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Falha = { ok: false; erro: string }

async function linhasDoDono(sb: Db, userId: string): Promise<LinhaUnidadeBM[]> {
  const { data } = await sb.from('barbearia_unidades').select('barbearia_id, principal, ate, origem').eq('usuario_id', userId)
  return (data ?? []) as LinhaUnidadeBM[]
}

/** As unidades do dono (a principal primeiro) e qual está aberta. */
export async function lerUnidadesBM(
  userId: string,
  sb: Db = createAdminClient(),
  hoje: string = hojeSP()
): Promise<{ ok: true; abertaId: string | null; unidades: UnidadeBM[]; tipoAcesso: string | null } | Falha> {
  const { data: u, error } = await sb.from('usuarios').select('barbearia_id, tipo_acesso').eq('id', userId).maybeSingle()
  if (error) return { ok: false, erro: 'Não consegui ler sua conta. Tente de novo.' }
  if (!u) return { ok: false, erro: 'Essa conta não é do BarberMeta.' }
  const abertaId = (u.barbearia_id as string | null) ?? null
  const linhas = await linhasDoDono(sb, userId)
  const ids = Array.from(new Set([...linhas.map((l) => l.barbearia_id), ...(abertaId ? [abertaId] : [])]))
  const { data: bs } = ids.length
    ? await sb.from('barbearias').select('id, nome, onboarding_completo').in('id', ids)
    : { data: [] }
  return {
    ok: true,
    abertaId,
    unidades: montarUnidadesBM(linhas, (bs ?? []) as { id: string; nome: string | null; onboarding_completo: boolean | null }[], abertaId, hoje),
    tipoAcesso: (u.tipo_acesso as string | null) ?? null,
  }
}

/**
 * A principal ganha a linha dela quando entra a primeira unidade extra. Se a
 * conta não tem linha nenhuma, a barbearia aberta É a principal.
 */
export async function garantirPrincipalBM(sb: Db, userId: string, barbeariaAtual: string | null): Promise<{ ok: true } | Falha> {
  const linhas = await linhasDoDono(sb, userId)
  if (linhas.some((l) => l.principal)) return { ok: true }
  if (!barbeariaAtual) return { ok: false, erro: 'A conta não tem barbearia.' }
  if (linhas.some((l) => l.barbearia_id === barbeariaAtual)) return { ok: true }
  const { data: dono } = await sb.from('barbearia_unidades').select('usuario_id').eq('barbearia_id', barbeariaAtual).maybeSingle()
  if (dono && dono.usuario_id !== userId) return { ok: false, erro: 'A barbearia desta conta já é unidade de outro login.' }
  const { error } = await sb
    .from('barbearia_unidades')
    .insert({ barbearia_id: barbeariaAtual, usuario_id: userId, principal: true, ate: null, origem: 'principal' })
  return error ? { ok: false, erro: `Não consegui marcar a barbearia principal: ${error.message}` } : { ok: true }
}

/**
 * Troca a unidade aberta. Confere que é do dono e que não está vencida, muda
 * `usuarios.barbearia_id` e leva junto as notificações do celular do dono (as
 * inscrições ficam presas na barbearia; sem isso os lembretes continuariam
 * falando da unidade anterior).
 */
export async function trocarUnidadeBM(
  userId: string,
  barbeariaId: string,
  sb: Db = createAdminClient(),
  hoje: string = hojeSP()
): Promise<{ ok: true; configurar: boolean; nome: string } | Falha> {
  if (!UUID.test(barbeariaId)) return { ok: false, erro: 'Unidade inválida.' }
  const lidas = await lerUnidadesBM(userId, sb, hoje)
  if (!lidas.ok) return lidas
  const alvo = lidas.unidades.find((x) => x.id === barbeariaId)
  if (!alvo) return { ok: false, erro: 'Essa unidade não é da sua conta.' }
  if (alvo.vencida) return { ok: false, erro: `A unidade ${alvo.nome} venceu. Renove para abrir de novo.` }
  if (!alvo.aberta) {
    const { error } = await sb.from('usuarios').update({ barbearia_id: barbeariaId }).eq('id', userId)
    if (error) return { ok: false, erro: 'Não consegui trocar de unidade. Tente de novo.' }
    await sb.from('push_inscricoes').update({ barbearia_id: barbeariaId }).eq('usuario_id', userId)
  }
  return { ok: true, configurar: alvo.configurar, nome: alvo.nome }
}

/** Cria uma unidade nova (barbearia em branco, com o cadastro inicial por fazer). */
export async function criarUnidadeBM(
  sb: Db,
  d: { userId: string; nome: string; ate: string | null; origem: OrigemUnidadeBM; vendaId?: string | null }
): Promise<{ ok: true; barbeariaId: string; nome: string } | Falha> {
  const n = validarNomeUnidade(d.nome)
  if (!n.ok) return n
  const { data: u } = await sb.from('usuarios').select('barbearia_id').eq('id', d.userId).maybeSingle()
  if (!u) return { ok: false, erro: 'Essa conta não é do BarberMeta.' }
  const p = await garantirPrincipalBM(sb, d.userId, (u.barbearia_id as string | null) ?? null)
  if (!p.ok) return p
  const linhas = await linhasDoDono(sb, d.userId)
  if (linhas.length >= LIMITE_UNIDADES_BM) return { ok: false, erro: `Limite de ${LIMITE_UNIDADES_BM} barbearias por conta. Me chama no WhatsApp.` }
  const { data: b, error: eb } = await sb.from('barbearias').insert({ nome: n.nome, onboarding_completo: false }).select('id').single()
  if (eb || !b) return { ok: false, erro: `Não consegui criar a unidade: ${eb?.message ?? 'sem resposta'}` }
  const { error } = await sb.from('barbearia_unidades').insert({
    barbearia_id: b.id,
    usuario_id: d.userId,
    principal: false,
    ate: d.ate,
    origem: d.origem,
    venda_id: d.vendaId ?? null,
  })
  if (error) {
    await sb.from('barbearias').delete().eq('id', b.id)
    return { ok: false, erro: `Não consegui criar a unidade: ${error.message}` }
  }
  return { ok: true, barbeariaId: b.id as string, nome: n.nome }
}

/** +1 ano numa unidade extra do dono (a partir do vencimento, se ainda não venceu). */
export async function renovarUnidadeDoDonoBM(
  sb: Db,
  d: { userId: string; barbeariaId: string; hoje?: string }
): Promise<{ ok: true; ate: string; nome: string } | Falha> {
  const { data: l } = await sb
    .from('barbearia_unidades')
    .select('usuario_id, principal, ate, barbearias(nome)')
    .eq('barbearia_id', d.barbeariaId)
    .maybeSingle()
  if (!l || l.usuario_id !== d.userId) return { ok: false, erro: 'Essa unidade não é da conta.' }
  if (l.principal) return { ok: false, erro: 'A principal segue o acesso da conta: não tem renovação separada.' }
  const ate = validadeDaUnidade((l.ate as string | null) ?? null, d.hoje ?? hojeSP())
  const { error } = await sb.from('barbearia_unidades').update({ ate }).eq('barbearia_id', d.barbeariaId)
  if (error) return { ok: false, erro: `Não consegui renovar: ${error.message}` }
  return { ok: true, ate, nome: String(l.barbearias?.nome ?? 'Unidade') }
}

/** A unidade aberta venceu? (para trancar o painel dela; erro de leitura não tranca) */
export async function unidadeAbertaVencidaBM(sb: Db, userId: string, barbeariaId: string | null, hoje: string = hojeSP()): Promise<boolean> {
  if (!barbeariaId) return false
  try {
    const { data } = await sb.from('barbearia_unidades').select('usuario_id, principal, ate').eq('barbearia_id', barbeariaId).maybeSingle()
    if (!data || data.usuario_id !== userId) return false
    return unidadeBMVencida(data as { principal: boolean; ate: string | null }, hoje)
  } catch {
    return false
  }
}

/** Quem é dono da barbearia: a conta que está nela agora e a dona da unidade. */
export async function donosDaBarbeariaBM(sb: Db, barbeariaId: string): Promise<string[]> {
  const [a, b] = await Promise.all([
    sb.from('usuarios').select('id').eq('barbearia_id', barbeariaId),
    sb.from('barbearia_unidades').select('usuario_id').eq('barbearia_id', barbeariaId),
  ])
  const ids = [
    ...((a.data ?? []) as { id: string }[]).map((x) => x.id),
    ...((b.data ?? []) as { usuario_id: string }[]).map((x) => x.usuario_id),
  ]
  return Array.from(new Set(ids))
}

/** "2027-12-07" do valido_ate da conta (fuso São Paulo). */
function diaSP(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** A conta pelo e-mail: igual (o normal, em minúsculas) ou sem diferenciar maiúsculas (contas antigas). */
async function contaPorEmail(sb: Db, email: string, colunas: string) {
  const { data } = await sb.from('usuarios').select(colunas).eq('email', email).maybeSingle()
  if (data) return data
  const semCuringa = email.replace(/[\\%_]/g, (c) => `\\${c}`)
  const { data: outra } = await sb.from('usuarios').select(colunas).ilike('email', semCuringa).limit(1).maybeSingle()
  return outra ?? null
}

export type VinculoBM ={ principal: { email: string; barbearia: string }; unidade: { email: string; barbearia: string; ate: string | null } }

/**
 * ADMIN · junta a barbearia de outra conta (a que a pessoa comprou para a
 * segunda unidade) no login principal, como unidade. Nada é apagado: a conta
 * antiga continua entrando na barbearia dela; o dono passa a trocar de
 * unidade pelo login principal. A unidade herda a validade da conta antiga
 * (vitalícia: sem prazo; anual: a data que ela já tinha).
 */
export async function vincularContaComoUnidadeBM(
  sb: Db,
  d: { emailPrincipal: string; emailUnidade: string }
): Promise<({ ok: true } & VinculoBM) | Falha> {
  const ePrincipal = d.emailPrincipal.trim().toLowerCase()
  const eUnidade = d.emailUnidade.trim().toLowerCase()
  if (!ePrincipal || !eUnidade) return { ok: false, erro: 'Coloque os dois e-mails.' }
  if (ePrincipal === eUnidade) return { ok: false, erro: 'Os dois e-mails são iguais.' }
  const COLUNAS = 'id, email, barbearia_id, tipo_acesso, valido_ate, barbearias(nome)'
  const [p, u] = await Promise.all([contaPorEmail(sb, ePrincipal, COLUNAS), contaPorEmail(sb, eUnidade, COLUNAS)])
  if (!p) return { ok: false, erro: `Não achei a conta ${ePrincipal} no BarberMeta.` }
  if (!u) return { ok: false, erro: `Não achei a conta ${eUnidade} no BarberMeta.` }
  if (!u.barbearia_id) return { ok: false, erro: 'A conta da unidade não tem barbearia.' }

  const linhasP = await linhasDoDono(sb, p.id)
  if (linhasP.some((l) => l.barbearia_id === u.barbearia_id)) return { ok: false, erro: 'Essa barbearia já é unidade desse login.' }
  const { data: dona } = await sb.from('barbearia_unidades').select('usuario_id').eq('barbearia_id', u.barbearia_id).maybeSingle()
  if (dona) return { ok: false, erro: 'Essa barbearia já é unidade de outro login. Desfaça lá antes.' }
  if (p.barbearia_id === u.barbearia_id) return { ok: false, erro: 'As duas contas já usam a mesma barbearia.' }
  if (linhasP.length >= LIMITE_UNIDADES_BM) return { ok: false, erro: `Limite de ${LIMITE_UNIDADES_BM} barbearias por conta.` }

  const g = await garantirPrincipalBM(sb, p.id, (p.barbearia_id as string | null) ?? null)
  if (!g.ok) return g
  const ate = u.tipo_acesso === 'vitalicio' ? null : diaSP(u.valido_ate as string | null)
  const { error } = await sb.from('barbearia_unidades').insert({
    barbearia_id: u.barbearia_id,
    usuario_id: p.id,
    principal: false,
    ate,
    origem: 'vinculo',
  })
  if (error) return { ok: false, erro: `Não consegui vincular: ${error.message}` }
  return {
    ok: true,
    principal: { email: String(p.email), barbearia: String(p.barbearias?.nome ?? 'Barbearia') },
    unidade: { email: String(u.email), barbearia: String(u.barbearias?.nome ?? 'Barbearia'), ate },
  }
}

/** ADMIN · as unidades extras já cadastradas (para a lista da tela). */
export async function listarUnidadesBMAdmin(sb: Db): Promise<{ barbearia: string; email: string; ate: string | null; origem: string; criado_em: string }[]> {
  const { data } = await sb
    .from('barbearia_unidades')
    .select('ate, origem, criado_em, barbearias(nome), usuarios(email)')
    .eq('principal', false)
    .order('criado_em', { ascending: false })
    .limit(200)
  return ((data ?? []) as { ate: string | null; origem: string; criado_em: string; barbearias: { nome: string } | null; usuarios: { email: string } | null }[]).map((l) => ({
    barbearia: l.barbearias?.nome ?? 'Barbearia',
    email: l.usuarios?.email ?? '',
    ate: l.ate,
    origem: l.origem,
    criado_em: l.criado_em,
  }))
}
