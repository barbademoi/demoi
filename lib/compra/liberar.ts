import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { concederAcesso, senhaProvisoria } from '@/lib/tarefix/acessos'
import { avisarAdminTarefix, garantirTarefixDoDono } from '@/lib/tarefixModulo/liberacao'
import { cifrarAcesso } from '@/lib/tarefix/extrafixCifra'
import { enviarEmail, primeiroAdmin, SITE } from '@/lib/tarefix/extrafixEntrega'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'
import { calcularValidoAteAnual } from '@/lib/assinatura/hotmart'
import { normalizarWhatsapp } from '@/lib/whatsapp'
import { criarUnidade } from '@/lib/tarefix/unidadesServidor'
import { PRODUTO, ehProdutoCompra, reaisCompletos, type DetalhesUnidade, type ProdutoCompra } from './produtos'
import { emailDoAcessoCompra, remetenteCompra, type DadosAcesso } from './email'

/**
 * CHECKOUT PRÓPRIO · liberação depois do pagamento (sozinha ou pelo admin).
 * - Tarefix: conta só Tarefix (senha provisória) ou liga as tarefas na conta
 *   que o e-mail já tem (Extrafix ou BarberMeta).
 * - BarberMeta: conta nova (barbearia + login com senha provisória, 1 ano)
 *   ou +1 ano na conta que já existe. Vitalício não muda.
 * - Plus: libera o Financeiro e o Feedback Premiado na conta logada.
 * - Unidade extra: cria a barbearia nova na conta do dono (com os apps dele).
 * Só o servidor usa este módulo.
 */

type Buscar = (url: string, init: RequestInit) => Promise<Response>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export const URL_ADMIN_VENDAS = '/admin/tarefix#vendas'

export type Liberado = {
  email: string
  senha: string | null
  jaTinhaConta: boolean
  userId: string | null
  renovou?: boolean
  validoAte?: string | null
  vitalicio?: boolean
  clienteBarbermeta?: boolean
  /** algo que o admin precisa saber (vai no aviso do celular) */
  aviso?: string
  /** unidade extra criada */
  unidade?: { id: string; nome: string }
}

export type ResultadoLiberacaoCompra =
  | ({ ok: true; produto: ProdutoCompra; nome: string; whatsapp: string; empresa: string } & Liberado)
  | { ok: false; erro: string }

type Venda = {
  id: string
  produto: string
  status: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  user_id: string | null
  valor_centavos: number
  pago_metodo?: string | null
  pago_parcelas?: number | null
  /** unidade extra: nome, copiar e, depois de criada, o id */
  detalhes?: DetalhesUnidade | null
}

/** Conta no Auth com este e-mail (lista paginada: o Auth não busca por e-mail). */
async function authPorEmail(sb: Db, email: string): Promise<{ id: string; app_metadata?: Record<string, unknown> } | null> {
  for (let pagina = 1; pagina <= 50; pagina++) {
    const { data, error } = await sb.auth.admin.listUsers({ page: pagina, perPage: 200 })
    if (error || !data) return null
    const achado = (data.users as { id: string; email?: string; app_metadata?: Record<string, unknown> }[]).find((u) => (u.email ?? '').toLowerCase() === email)
    if (achado) return { id: achado.id, app_metadata: achado.app_metadata }
    if (data.users.length < 200) return null
  }
  return null
}

type ContaBM = { id: string; email: string; barbearia_id: string | null; tipo_acesso: string | null; valido_ate: string | null; whatsapp: string | null }
const CAMPOS_BM = 'id, email, barbearia_id, tipo_acesso, valido_ate, whatsapp'

/** A conta do BarberMeta deste pedido: pelo id da sessão, pelo e-mail, ou pelo login do Auth. */
async function contaBarberMeta(sb: Db, email: string, userId: string | null): Promise<ContaBM | null> {
  if (userId) {
    const { data } = await sb.from('usuarios').select(CAMPOS_BM).eq('id', userId).maybeSingle()
    if (data) return data as ContaBM
  }
  const { data } = await sb.from('usuarios').select(CAMPOS_BM).eq('email', email).maybeSingle()
  return (data as ContaBM | null) ?? null
}

// ── BarberMeta ──────────────────────────────────────────────────────────────

export async function liberarBarberMeta(d: { nome: string; email: string; empresa: string; whatsapp: string; userId: string | null }, agora = new Date()): Promise<({ ok: true } & Liberado) | { ok: false; erro: string }> {
  const sb = createAdminClient() as Db
  const email = d.email.trim().toLowerCase()
  const zap = normalizarWhatsapp(d.whatsapp)
  let conta = await contaBarberMeta(sb, email, d.userId)
  let auth: { id: string; app_metadata?: Record<string, unknown> } | null = null
  if (!conta) {
    auth = await authPorEmail(sb, email)
    if (auth) conta = await contaBarberMeta(sb, email, auth.id)
  }

  if (conta) {
    if (conta.tipo_acesso === 'vitalicio') {
      return { ok: true, email: conta.email, senha: null, jaTinhaConta: true, userId: conta.id, vitalicio: true, renovou: false, validoAte: null, aviso: 'a conta já era vitalícia (não precisava pagar): veja se devolve o pagamento' }
    }
    const atual = conta.valido_ate ? new Date(conta.valido_ate) : null
    const validoAte = calcularValidoAteAnual(agora, atual && !isNaN(atual.getTime()) ? atual : null).toISOString()
    const eraMensal = conta.tipo_acesso === 'mensal'
    const patch: Record<string, unknown> = { tipo_acesso: 'anual', periodicidade: 'anual', status_assinatura: 'ativa', valido_ate: validoAte }
    // a renovação de assinante da Hotmart não pode ser encurtada por um aviso antigo dela
    if (eraMensal) patch.assinatura_id = null
    if (!conta.whatsapp && zap.ok) Object.assign(patch, { whatsapp: zap.numero, whatsapp_em: agora.toISOString() })
    const { error } = await sb.from('usuarios').update(patch).eq('id', conta.id)
    if (error) return { ok: false, erro: `Não consegui renovar o BarberMeta: ${error.message}` }
    return { ok: true, email: conta.email, senha: null, jaTinhaConta: true, userId: conta.id, renovou: true, validoAte, aviso: eraMensal ? 'era assinante mensal da Hotmart: cancele a assinatura dele lá' : undefined }
  }

  // conta nova: barbearia + login + cadastro (igual à compra pela Hotmart)
  const { data: barbearia, error: erroBarbearia } = await sb.from('barbearias').insert({ nome: d.empresa.slice(0, 80) || 'Minha barbearia', onboarding_completo: false }).select('id').single()
  if (erroBarbearia || !barbearia) return { ok: false, erro: 'Não consegui criar a barbearia.' }
  const barbeariaId = barbearia.id as string

  const senha = senhaProvisoria()
  let userId: string
  let reaproveitou = false
  const { data: criado, error: erroAuth } = await sb.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome: d.nome } })
  if (erroAuth || !criado?.user) {
    // quem já usa o Tarefix ou o Extrafix: o mesmo login ganha o BarberMeta
    const existente = auth ?? (await authPorEmail(sb, email))
    const { error: erroLibera } = existente
      ? await sb.auth.admin.updateUserById(existente.id, { email_confirm: true, app_metadata: { ...(existente.app_metadata ?? {}), tarefix_only: false } })
      : { error: erroAuth }
    if (!existente || erroLibera) {
      await sb.from('barbearias').delete().eq('id', barbeariaId)
      return { ok: false, erro: 'Não consegui criar o login.' }
    }
    userId = existente.id
    reaproveitou = true
  } else {
    userId = criado.user.id as string
  }

  const validoAte = calcularValidoAteAnual(agora, null).toISOString()
  const { error: erroUsuario } = await sb.from('usuarios').insert({
    id: userId,
    barbearia_id: barbeariaId,
    email,
    senha_definida: true,
    // como no Extrafix: entra direto com a senha provisória (sem a troca
    // obrigatória no primeiro login); quem quiser troca em "Esqueci a senha"
    senha_temporaria: false,
    tipo_acesso: 'anual',
    periodicidade: 'anual',
    status_assinatura: 'ativa',
    valido_ate: validoAte,
    origem: 'checkout',
    ...(zap.ok ? { whatsapp: zap.numero, whatsapp_em: agora.toISOString() } : {}),
  })
  if (erroUsuario) {
    // nunca apaga a conta reaproveitada: ela é o acesso ao Tarefix/Extrafix
    if (reaproveitou) await sb.auth.admin.updateUserById(userId, { app_metadata: { tarefix_only: true } })
    else await sb.auth.admin.deleteUser(userId)
    await sb.from('barbearias').delete().eq('id', barbeariaId)
    return { ok: false, erro: `Não consegui criar o cadastro: ${erroUsuario.message}` }
  }
  return { ok: true, email, senha: reaproveitou ? null : senha, jaTinhaConta: reaproveitou, userId, renovou: false, validoAte }
}

// ── Tarefix ─────────────────────────────────────────────────────────────────

export async function liberarTarefixCompra(adminId: string, v: Venda, agora = new Date()): Promise<({ ok: true } & Liberado) | { ok: false; erro: string }> {
  const email = String(v.email).toLowerCase()
  const sb = createAdminClient() as Db
  // cliente do BarberMeta: o Tarefix entra como módulo da conta dele (mesmo login)
  const bm = await contaBarberMeta(sb, email, v.user_id)
  if (bm) {
    const r = await garantirTarefixDoDono({ userId: bm.id, email: bm.email, nomeBarbearia: v.empresa, nomeDono: v.nome })
    if (!r.ok) return r
    if (bm.barbearia_id) {
      const quando = agora.toISOString()
      await sb.from('tarefix_licencas').upsert(
        {
          barbearia_id: bm.barbearia_id,
          status: 'active',
          amount_cents: v.valor_centavos,
          nome_barbearia: v.empresa,
          whatsapp: v.whatsapp || null,
          payer_name: v.nome,
          payment_note: `checkout ${v.id}`.slice(0, 240),
          requested_by: bm.id,
          requested_at: quando,
          reviewed_at: quando,
          rejection_reason: null,
          updated_at: quando,
        },
        { onConflict: 'barbearia_id' }
      )
    }
    return { ok: true, email: bm.email, senha: null, jaTinhaConta: true, userId: bm.id, clienteBarbermeta: true }
  }
  const db = createTarefixAdmin()
  const { data: jaDono } = await db.from('donos').select('id, empresa_id').eq('email', email).maybeSingle()
  if (jaDono) {
    // já usa o Extrafix (mesmo login): só liga as tarefas na empresa dele
    const { error } = await db.from('empresas').update({ tarefix: true, ativo: true }).eq('id', jaDono.empresa_id)
    if (error) return { ok: false, erro: `Erro ao liberar o Tarefix: ${error.message}` }
    return { ok: true, email, senha: null, jaTinhaConta: true, userId: jaDono.id as string }
  }
  const r = await concederAcesso(adminId, { nome: v.nome, email, empresa: v.empresa })
  if (!r.ok) return r
  const { data: dono } = await db.from('donos').select('id').eq('email', email).maybeSingle()
  return { ok: true, email: r.email, senha: r.senha, jaTinhaConta: r.jaTinhaConta, userId: (dono?.id as string | undefined) ?? null }
}

// ── Plus ────────────────────────────────────────────────────────────────────

export async function liberarPlusCompra(v: Venda, agora = new Date()): Promise<({ ok: true } & Liberado) | { ok: false; erro: string }> {
  const sb = createAdminClient() as Db
  const conta = await contaBarberMeta(sb, String(v.email).toLowerCase(), v.user_id)
  if (!conta) return { ok: false, erro: 'Não achei a conta do BarberMeta desta compra.' }
  const linha = { email: conta.email.toLowerCase(), active: true, source: `checkout:${v.id}`.slice(0, 120), updated_at: agora.toISOString() }
  const [fin, fb] = await Promise.all([
    sb.from('financeiro_grants').upsert(linha, { onConflict: 'email' }),
    sb.from('feedback_grants').upsert(linha, { onConflict: 'email' }),
  ])
  if (fin.error || fb.error) return { ok: false, erro: `Não consegui liberar o Plus: ${(fin.error ?? fb.error).message}` }
  return { ok: true, email: conta.email, senha: null, jaTinhaConta: true, userId: conta.id }
}

// ── Unidade extra ───────────────────────────────────────────────────────────

export async function liberarUnidadeCompra(v: Venda): Promise<({ ok: true } & Liberado) | { ok: false; erro: string }> {
  const db = createTarefixAdmin()
  const email = String(v.email).toLowerCase()
  type DonoLinha = { id: string; email: string | null; empresa_id: string }
  let dono: DonoLinha | null = null
  if (v.user_id) dono = ((await db.from('donos').select('id, email, empresa_id').eq('id', v.user_id).maybeSingle()).data as DonoLinha | null) ?? null
  if (!dono) dono = ((await db.from('donos').select('id, email, empresa_id').eq('email', email).maybeSingle()).data as DonoLinha | null) ?? null
  if (!dono) return { ok: false, erro: 'Não achei o dono desta compra no Tarefix.' }
  const det: DetalhesUnidade = v.detalhes ?? { unidade: v.empresa, copiar: true, copiar_de: null }
  const pedido = det.unidade || v.empresa
  const conta = { email: dono.email || email, senha: null, jaTinhaConta: true, userId: dono.id }

  // liberação repetida (a unidade foi criada e algo falhou depois): não cria outra
  if (det.empresa_id) {
    const { data: ja } = await db.from('empresas').select('id, nome').eq('id', det.empresa_id).eq('matriz_id', dono.empresa_id).maybeSingle()
    if (ja) return { ok: true, ...conta, unidade: { id: ja.id as string, nome: ja.nome as string } }
  }
  const r = await criarUnidade({ principalId: dono.empresa_id, nome: pedido, copiar: det.copiar !== false, copiarDe: det.copiar_de, nomeLivre: true }, db)
  if (!r.ok) return r
  await db.from('vendas').update({ detalhes: { ...det, unidade: r.nome, empresa_id: r.id } }).eq('id', v.id)
  return { ok: true, ...conta, unidade: { id: r.id, nome: r.nome }, aviso: r.nome !== pedido ? `já existia uma barbearia "${pedido}": a nova ficou "${r.nome}"` : undefined }
}

// ── Aprovação (sozinha ou pelo admin) ───────────────────────────────────────

/** Libera o pedido e marca a venda como liberada (com o login guardado cifrado). */
export async function liberarPedidoCompra(adminId: string, id: string, agora = new Date()): Promise<ResultadoLiberacaoCompra> {
  const db = createTarefixAdmin()
  const { data } = await db.from('vendas').select('*').eq('id', id).maybeSingle()
  const v = data as Venda | null
  if (!v || !ehProdutoCompra(v.produto)) return { ok: false, erro: 'Pedido não encontrado.' }
  if (v.status !== 'pendente') return { ok: false, erro: 'Este pedido já foi decidido.' }
  const produto = v.produto
  const r =
    produto === 'barbermeta'
      ? await liberarBarberMeta({ nome: v.nome, email: v.email, empresa: v.empresa, whatsapp: v.whatsapp, userId: v.user_id }, agora)
      : produto === 'plus'
        ? await liberarPlusCompra(v, agora)
        : produto === 'unidade'
          ? await liberarUnidadeCompra(v)
          : await liberarTarefixCompra(adminId, v, agora)
  if (!r.ok) return r
  await db
    .from('vendas')
    .update({ status: 'liberada', revisado_em: agora.toISOString(), user_id: r.userId ?? v.user_id ?? null, acesso_cifrado: cifrarAcesso({ email: r.email, senha: r.senha }) })
    .eq('id', id)
  return { ...r, ok: true, produto, nome: v.nome, whatsapp: v.whatsapp, empresa: v.empresa }
}

export function dadosDoAcesso(r: Extract<ResultadoLiberacaoCompra, { ok: true }>, site: string): DadosAcesso {
  return { produto: r.produto, nome: r.nome, email: r.email, senha: r.senha, site, renovou: r.renovou, validoAte: r.validoAte, vitalicio: r.vitalicio, clienteBarbermeta: r.clienteBarbermeta, unidade: r.unidade ?? null }
}

/** Manda o e-mail do acesso e anota na venda (enviado ou o erro). */
export async function entregarAcessoCompra(vendaId: string, d: DadosAcesso, buscar: Buscar = fetch, agora = new Date()): Promise<{ ok: true } | { ok: false; erro: string }> {
  const e = emailDoAcessoCompra(d)
  const r = await enviarEmail({ para: d.email, assunto: e.assunto, html: e.html, texto: e.texto, de: remetenteCompra(d.produto) }, buscar)
  try {
    await createTarefixAdmin()
      .from('vendas')
      .update(r.ok ? { email_acesso_em: agora.toISOString(), email_acesso_erro: null } : { email_acesso_erro: r.erro })
      .eq('id', vendaId)
  } catch {
    // anotar é bônus
  }
  if (!r.ok) console.error('[compra/email]', r.erro)
  return r
}

/**
 * Pagamento conferido: libera sozinho, manda o login por e-mail e avisa o
 * admin. Se não der, a venda fica "paga" e o admin aprova no painel.
 */
export async function liberarPedidoPago(id: string, origem: string = SITE, buscar: Buscar = fetch, agora = new Date()): Promise<'liberada' | 'manual'> {
  const db = createTarefixAdmin()
  const { data } = await db.from('vendas').select('id, produto, status, empresa, valor_centavos, pago_metodo, pago_parcelas').eq('id', id).maybeSingle()
  const v = data as Pick<Venda, 'id' | 'produto' | 'status' | 'empresa' | 'valor_centavos' | 'pago_metodo' | 'pago_parcelas'> | null
  if (!v || !ehProdutoCompra(v.produto) || v.status !== 'pendente') return 'manual'
  const nome = PRODUTO[v.produto].nome
  const o = v.produto === 'unidade' ? 'a' : 'o' // "Unidade extra vendida"
  const reais = reaisCompletos(v.valor_centavos)
  const forma = rotuloMetodo(v.pago_metodo ?? null, v.pago_parcelas ?? null)
  const tag = `compra-paga:${id}`

  const admin = await primeiroAdmin()
  const r = admin ? await liberarPedidoCompra(admin.id, id, agora) : ({ ok: false, erro: 'nenhum admin cadastrado' } as const)
  if (!r.ok) {
    await avisarAdminTarefix(`${nome} pag${o}: ${v.empresa} · ${reais} · ${forma}. Não consegui liberar sozinho (${r.erro}). Aprove no painel.`, {
      titulo: `💰 ${nome} pag${o}: aprove no painel`,
      corpo: `${v.empresa} · ${reais} · ${forma}. Não consegui liberar sozinho (${r.erro}). Toque para aprovar.`,
      url: URL_ADMIN_VENDAS,
      tag,
    })
    return 'manual'
  }
  await db.from('vendas').update({ liberada_auto: true }).eq('id', id)
  const e = await entregarAcessoCompra(id, dadosDoAcesso(r, origem), buscar, agora)
  const oQue = r.unidade ? `Unidade "${r.unidade.nome}" criada.` : r.vitalicio ? 'A conta já era vitalícia.' : r.renovou ? 'Renovou por mais 1 ano.' : r.jaTinhaConta ? 'Liberado na conta que ele já tinha.' : 'Conta criada.'
  const email = e.ok ? (r.unidade ? 'Confirmação enviada por e-mail.' : 'Login enviado por e-mail.') : 'O e-mail falhou: mande o acesso no WhatsApp.'
  await avisarAdminTarefix(`${nome} vendid${o}: ${v.empresa} · ${reais} · ${forma}. ${oQue}${r.aviso ? ` Atenção: ${r.aviso}.` : ''}`, {
    titulo: `✅ ${nome} vendid${o}: ${v.empresa}`,
    corpo: `${reais} · ${forma}. ${oQue} ${email}${r.aviso ? ` Atenção: ${r.aviso}.` : ''}`,
    url: URL_ADMIN_VENDAS,
    tag,
  })
  return 'liberada'
}
