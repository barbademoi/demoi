import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { concederAcesso, senhaProvisoria } from '@/lib/tarefix/acessos'
import { avisarAdminTarefix, garantirTarefixDoDono } from '@/lib/tarefixModulo/liberacao'
import { cifrarAcesso } from '@/lib/tarefix/extrafixCifra'
import { enviarEmail, primeiroAdmin, SITE } from '@/lib/tarefix/extrafixEntrega'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'
import { calcularValidoAteAnual } from '@/lib/assinatura/hotmart'
import { normalizarWhatsapp } from '@/lib/whatsapp'
import { PRODUTO, ehProdutoCompra, marcaDaCompra, reaisCompletos, type DetalhesUnidade, type ProdutoCompra } from './produtos'
import { liberarUnidade, type UnidadeLiberada } from './unidade'
import { NOME_APP, dataDaUnidade, marcaDosApps, nomeDosApps } from '@/lib/tarefix/unidades'
import { validadeMaisUmAno } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { emailDoAcessoCompra, remetenteCompra, type DadosAcesso } from './email'

/**
 * CHECKOUT PRÓPRIO · liberação depois do pagamento (sozinha ou pelo admin).
 * - Tarefix (anual): conta só Tarefix (senha provisória) ou liga as tarefas
 *   na conta que o e-mail já tem (Extrafix ou BarberMeta); quem já tem renova
 *   (+1 ano a partir do vencimento).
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
  /** unidade extra: criada, renovada ou com app novo */
  unidade?: UnidadeLiberada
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
  /** unidade extra: nome, copiar e, depois de criada, o id; Tarefix: a validade gravada */
  detalhes?: DetalhesUnidade | { tarefix_ate?: string } | null
}

/**
 * Até quando o Tarefix comprado vale: +1 ano (a renovação soma a partir do
 * vencimento que ainda não passou). A venda do Tarefix guarda a data: liberar
 * de novo usa a mesma e não soma outro ano.
 */
async function anoDeTarefix(db: Db, empresaId: string, v: Venda, agora: Date, novo = false): Promise<{ ate: string; renovou: boolean }> {
  const d = v.produto === 'tarefix' ? (v.detalhes as { tarefix_ate?: string; renovou?: boolean } | null | undefined) : null
  if (d?.tarefix_ate && /^\d{4}-\d{2}-\d{2}$/.test(d.tarefix_ate)) return { ate: d.tarefix_ate, renovou: d.renovou === true }
  let atual: string | null = null
  if (!novo) {
    const { data: emp } = await db.from('empresas').select('tarefix, tarefix_ate').eq('id', empresaId).maybeSingle()
    atual = emp?.tarefix === false ? null : ((emp?.tarefix_ate as string | null | undefined) ?? null)
  }
  const ate = validadeMaisUmAno(atual, hojeSP(agora))
  const renovou = Boolean(atual)
  if (v.produto === 'tarefix') await db.from('vendas').update({ detalhes: { tarefix_ate: ate, renovou } }).eq('id', v.id)
  return { ate, renovou }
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
  const db = createTarefixAdmin()
  if (bm) {
    // a validade sai do que a empresa tinha antes de ligar as tarefas
    const antes = (await db.from('donos').select('empresa_id').eq('id', bm.id).maybeSingle()).data
    const ateAntes = antes ? await anoDeTarefix(db, antes.empresa_id as string, v, agora) : null
    const r = await garantirTarefixDoDono({ userId: bm.id, email: bm.email, nomeBarbearia: v.empresa, nomeDono: v.nome })
    if (!r.ok) return r
    const dono = antes ?? (await db.from('donos').select('empresa_id').eq('id', bm.id).maybeSingle()).data
    const ano = ateAntes ?? (dono ? await anoDeTarefix(db, dono.empresa_id as string, v, agora, true) : null)
    const validoAte = ano?.ate ?? null
    if (dono && validoAte) await db.from('empresas').update({ tarefix_ate: validoAte }).eq('id', dono.empresa_id)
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
    return { ok: true, email: bm.email, senha: null, jaTinhaConta: true, userId: bm.id, clienteBarbermeta: true, validoAte, renovou: ano?.renovou ?? false }
  }
  const { data: jaDono } = await db.from('donos').select('id, empresa_id').eq('email', email).maybeSingle()
  if (jaDono) {
    // já usa o Extrafix (mesmo login): liga as tarefas na empresa dele; quem já tem, renova
    const { ate: validoAte, renovou } = await anoDeTarefix(db, jaDono.empresa_id as string, v, agora)
    const { error } = await db.from('empresas').update({ tarefix: true, ativo: true, tarefix_ate: validoAte }).eq('id', jaDono.empresa_id)
    if (error) return { ok: false, erro: `Erro ao liberar o Tarefix: ${error.message}` }
    return { ok: true, email, senha: null, jaTinhaConta: true, userId: jaDono.id as string, validoAte, renovou }
  }
  const r = await concederAcesso(adminId, { nome: v.nome, email, empresa: v.empresa })
  if (!r.ok) return r
  const { data: dono } = await db.from('donos').select('id, empresa_id').eq('email', email).maybeSingle()
  const validoAte = dono ? (await anoDeTarefix(db, dono.empresa_id as string, v, agora, true)).ate : null
  if (dono && validoAte) await db.from('empresas').update({ tarefix_ate: validoAte }).eq('id', dono.empresa_id)
  return { ok: true, email: r.email, senha: r.senha, jaTinhaConta: r.jaTinhaConta, userId: (dono?.id as string | undefined) ?? null, validoAte }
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

export async function liberarUnidadeCompra(adminId: string, v: Venda, agora = new Date()): Promise<({ ok: true } & Liberado) | { ok: false; erro: string }> {
  // oferta com o Tarefix: a mesma liberação da compra do Tarefix (também para cliente do BarberMeta)
  // (com o e-mail do próprio dono: nunca cria outra conta)
  const ligarTarefix = async (): Promise<{ ok: true } | { ok: false; erro: string }> => {
    const db = createTarefixAdmin()
    const dono = v.user_id ? (await db.from('donos').select('email, empresa_id').eq('id', v.user_id).maybeSingle()).data : null
    if (!dono) return { ok: false, erro: 'Não achei a conta do dono para liberar o Tarefix.' }
    const principal = (await db.from('empresas').select('nome').eq('id', dono.empresa_id).maybeSingle()).data
    const r = await liberarTarefixCompra(
      adminId,
      { ...v, email: (dono.email as string | null) || v.email, empresa: (principal?.nome as string | undefined) ?? v.empresa, valor_centavos: PRODUTO.tarefix.centavos },
      agora
    )
    return r.ok ? { ok: true } : r
  }
  const r = await liberarUnidade({ ...v, detalhes: v.detalhes as DetalhesUnidade | null | undefined }, undefined, undefined, ligarTarefix)
  if (!r.ok) return r
  return { ok: true, email: r.email, senha: null, jaTinhaConta: true, userId: r.donoId, unidade: r.unidade, aviso: r.aviso }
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
          ? await liberarUnidadeCompra(adminId, v, agora)
          : await liberarTarefixCompra(adminId, v, agora)
  if (!r.ok) return r
  await db
    .from('vendas')
    .update({ status: 'liberada', revisado_em: agora.toISOString(), user_id: r.userId ?? v.user_id ?? null, acesso_cifrado: cifrarAcesso({ email: r.email, senha: r.senha }) })
    .eq('id', id)
  return { ...r, ok: true, produto, nome: v.nome, whatsapp: v.whatsapp, empresa: v.empresa }
}

export function dadosDoAcesso(r: Extract<ResultadoLiberacaoCompra, { ok: true }>, site: string): DadosAcesso {
  return {
    produto: r.produto,
    nome: r.nome,
    email: r.email,
    senha: r.senha,
    site,
    renovou: r.renovou,
    validoAte: r.validoAte,
    vitalicio: r.vitalicio,
    clienteBarbermeta: r.clienteBarbermeta,
    unidade: r.unidade ?? null,
    marca: marcaDaCompra(r.produto, r.unidade ? marcaDosApps(r.unidade.apps) : null),
  }
}

/** Manda o e-mail do acesso e anota na venda (enviado ou o erro). */
export async function entregarAcessoCompra(vendaId: string, d: DadosAcesso, buscar: Buscar = fetch, agora = new Date()): Promise<{ ok: true } | { ok: false; erro: string }> {
  const e = emailDoAcessoCompra(d)
  const r = await enviarEmail({ para: d.email, assunto: e.assunto, html: e.html, texto: e.texto, de: remetenteCompra(d.produto, undefined, d.marca) }, buscar)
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

/** Nome da venda no aviso do admin ("Unidade extra vendida", "App extra vendido"). */
export function nomeDaVenda(produto: ProdutoCompra, detalhes?: DetalhesUnidade | null): { nome: string; o: 'o' | 'a' } {
  if (produto !== 'unidade') return { nome: PRODUTO[produto].nome, o: 'o' }
  if (detalhes?.tipo === 'renovar') return { nome: 'Renovação de unidade', o: 'a' }
  if (detalhes?.tipo === 'app') return { nome: 'App extra na unidade', o: 'o' }
  if (detalhes?.oferta) return { nome: `Oferta ${NOME_APP[detalhes.oferta]} + unidade`, o: 'a' }
  return { nome: 'Unidade extra', o: 'a' }
}

/** O que a liberação fez na unidade (aviso do admin). */
export function oQueDaUnidade(u: UnidadeLiberada): string {
  const ate = u.ate ? ` até ${dataDaUnidade(u.ate)}` : ''
  if (u.tipo === 'renovar') return `Renovada: ${u.nome}${ate}.`
  if (u.tipo === 'app' && u.app) return `${NOME_APP[u.app]} liberado na unidade "${u.nome}".`
  const criada = `Unidade "${u.nome}" criada (${nomeDosApps(u.apps)}${ate}).`
  return u.oferta ? `${NOME_APP[u.oferta]} liberado na conta. ${criada}` : criada
}

/**
 * Pagamento conferido: libera sozinho, manda o login por e-mail e avisa o
 * admin. Se não der, a venda fica "paga" e o admin aprova no painel.
 */
export async function liberarPedidoPago(id: string, origem: string = SITE, buscar: Buscar = fetch, agora = new Date()): Promise<'liberada' | 'manual'> {
  const db = createTarefixAdmin()
  const { data } = await db.from('vendas').select('*').eq('id', id).maybeSingle()
  const v = data as Venda | null
  if (!v || !ehProdutoCompra(v.produto) || v.status !== 'pendente') return 'manual'
  const { nome, o } = nomeDaVenda(v.produto, v.produto === 'unidade' ? (v.detalhes as DetalhesUnidade | null | undefined) : null)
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
  const oQue = r.unidade ? oQueDaUnidade(r.unidade) : r.vitalicio ? 'A conta já era vitalícia.' : r.renovou ? 'Renovou por mais 1 ano.' : r.jaTinhaConta ? 'Liberado na conta que ele já tinha.' : 'Conta criada.'
  const email = e.ok ? (r.unidade ? 'Confirmação enviada por e-mail.' : 'Login enviado por e-mail.') : 'O e-mail falhou: mande o acesso no WhatsApp.'
  await avisarAdminTarefix(`${nome} vendid${o}: ${v.empresa} · ${reais} · ${forma}. ${oQue}${r.aviso ? ` Atenção: ${r.aviso}.` : ''}`, {
    titulo: `✅ ${nome} vendid${o}: ${v.empresa}`,
    corpo: `${reais} · ${forma}. ${oQue} ${email}${r.aviso ? ` Atenção: ${r.aviso}.` : ''}`,
    url: URL_ADMIN_VENDAS,
    tag,
  })
  return 'liberada'
}
