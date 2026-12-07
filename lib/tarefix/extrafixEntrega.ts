import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { aprovarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import { aoVivoJaFoi, LANCAMENTO, quandoTexto, reaisDeCentavos, type Implantacao } from '@/lib/tarefix/extrafixLancamento'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'

/**
 * EXTRAFIX · entrega do acesso depois do pagamento.
 * - Pagou na InfinitePay (conferido): a conta é criada sozinha (igual ao
 *   "Aprovar": só Extrafix, 365 dias), o login vai por e-mail e aparece na
 *   tela "Pagamento aprovado". O admin recebe "✅ Extrafix vendido".
 * - Aprovação manual (Pix de reserva) também manda o e-mail.
 * - Pedido de teste: nenhuma conta; o e-mail de exemplo vai para o admin.
 * Só o servidor usa este módulo.
 */

type Buscar = (url: string, init: RequestInit) => Promise<Response>

export const SITE = 'https://www.barbermeta.com.br'
const ZAP = LANCAMENTO.suporte

/** "Extrafix <endereço do RESEND_FROM_EMAIL>" (aceita o env com ou sem nome). */
export function remetente(env: string | undefined = process.env.RESEND_FROM_EMAIL): string {
  const m = (env ?? '').match(/<([^>]+)>/)
  const addr = (m ? m[1] : env ?? '').trim() || 'onboarding@resend.dev'
  return `Extrafix <${addr}>`
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** jo***@gmail.com */
export function mascararEmail(email: string): string {
  const [u, d] = String(email ?? '').split('@')
  if (!d) return ''
  return `${u.slice(0, Math.min(2, u.length))}***@${d}`
}

export function textoImplantacaoEmail(i: Implantacao, linkGravacao?: string | null, agora: Date = new Date()): string {
  if (i === 'ao-vivo' && !aoVivoJaFoi(agora)) return `Implantação ao vivo comigo: ${quandoTexto(LANCAMENTO.aoVivo)}, pelo Google Meet. O link chega no seu WhatsApp no domingo à noite.`
  return linkGravacao
    ? `A aula de como usar já está dentro do app, no topo da tela de vendas. Se preferir, assista aqui: ${linkGravacao}`
    : 'Pra começar, abra o Como usar dentro do app: é o passo a passo com as telas, do catálogo ao plano de cada barbeiro.'
}

/** E-mail com o acesso (assunto, HTML e texto). */
export function emailDoAcesso(d: { nome: string; email: string; senha: string | null; site: string; implantacao: Implantacao; linkGravacao?: string | null; teste?: boolean }): { assunto: string; html: string; texto: string } {
  const primeiro = (d.nome || '').trim().split(/\s+/)[0] || 'tudo bem'
  const entrar = `${d.site}/extrafix/entrar`
  const senha = d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).'
  const passo = 'Primeiro passo: abra o link no celular, coloque o Extrafix na tela inicial (iPhone: Compartilhar → Adicionar à Tela de Início · Android: menu ⋮ → Instalar app) e ative as notificações quando ele pedir.'
  const implantacao = textoImplantacaoEmail(d.implantacao, d.linkGravacao)
  const garantia = `Você tem ${LANCAMENTO.diasDeGarantia} dias de garantia. Se não for pra sua barbearia, me chama no WhatsApp ${ZAP}.`
  const aviso = d.teste ? 'TESTE DO CHECKOUT: nenhuma conta foi criada. É assim que o comprador recebe o acesso (a senha abaixo é só de exemplo).' : ''
  const texto = [
    ...(aviso ? [aviso, ''] : []),
    `Oi, ${primeiro}!`,
    '',
    'Seu pagamento foi aprovado e o seu acesso ao Extrafix já está liberado.',
    '',
    `Acesso: ${entrar}`,
    `E-mail: ${d.email}`,
    senha,
    '',
    passo,
    '',
    implantacao,
    '',
    garantia,
    '',
    'Carlos · Extrafix',
  ].join('\n')
  const p = (t: string, estilo = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;${estilo}">${t}</p>`
  const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:Inter,'Segoe UI',Roboto,Arial,sans-serif;color:#18181b">
<div style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7">
<div style="background:#0B0B0C;padding:22px 28px"><span style="font-size:26px;font-weight:800;letter-spacing:-0.04em;color:#ffffff">e<span style="color:#39FF14">x</span>trafix</span></div>
<div style="padding:28px">
${aviso ? p(esc(aviso), 'background:#FEF3C7;border-radius:10px;padding:10px 12px;font-size:14px') : ''}
${p(`Oi, ${esc(primeiro)}!`)}
${p('Seu pagamento foi aprovado e o seu acesso ao <b>Extrafix</b> já está liberado.')}
<div style="background:#f4f4f5;border-radius:12px;padding:16px 18px;margin:0 0 18px;font-size:16px;line-height:1.7">
E-mail: <b>${esc(d.email)}</b><br>${d.senha ? `Senha provisória: <b style="font-family:ui-monospace,Menlo,monospace;font-size:17px">${esc(d.senha)}</b>` : 'Senha: <b>a mesma que você já usa</b> (esse e-mail já tinha conta).'}
</div>
<p style="margin:0 0 22px"><a href="${esc(entrar)}" style="display:inline-block;background:#17A30A;color:#ffffff;text-decoration:none;font-weight:800;font-size:16px;padding:13px 22px;border-radius:999px">Entrar no Extrafix</a></p>
${p(esc(passo))}
${p(esc(implantacao).replace(/(https:\/\/\S+)/, '<a href="$1" style="color:#17A30A">$1</a>'))}
${p(esc(garantia), 'color:#52525b;font-size:14px')}
${p('Carlos · Extrafix', 'margin:0;color:#52525b;font-size:14px')}
</div></div></body></html>`
  return { assunto: `${d.teste ? '[TESTE] ' : ''}Seu acesso ao Extrafix está liberado`, html, texto }
}

/** Manda pelo Resend (a mesma conta do BarberMeta). */
export async function enviarEmail(m: { para: string; assunto: string; html: string; texto: string; de?: string }, buscar: Buscar = fetch): Promise<{ ok: true } | { ok: false; erro: string }> {
  const chave = process.env.RESEND_API_KEY
  if (!chave) return { ok: false, erro: 'RESEND_API_KEY não configurada' }
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 10_000)
  try {
    const r = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: m.de ?? remetente(), to: [m.para], subject: m.assunto, html: m.html, text: m.texto }),
      signal: ctl.signal,
      cache: 'no-store',
    })
    if (r.ok) return { ok: true }
    let msg = ''
    try {
      const j = (await r.json()) as { message?: string }
      msg = j?.message ?? ''
    } catch {
      msg = ''
    }
    return { ok: false, erro: `Resend ${r.status}${msg ? `: ${msg.slice(0, 160)}` : ''}` }
  } catch {
    return { ok: false, erro: 'Não consegui falar com o Resend.' }
  } finally {
    clearTimeout(t)
  }
}

/** Manda o e-mail do acesso e anota na venda (enviado ou o erro). */
export async function entregarAcessoPorEmail(
  vendaId: string,
  d: { nome: string; email: string; senha: string | null; site: string; implantacao: Implantacao; linkGravacao?: string | null; teste?: boolean; para?: string },
  buscar: Buscar = fetch,
  agora = new Date()
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const e = emailDoAcesso(d)
  const r = await enviarEmail({ para: d.para ?? d.email, assunto: e.assunto, html: e.html, texto: e.texto }, buscar)
  try {
    await createTarefixAdmin()
      .from('vendas')
      .update(r.ok ? { email_acesso_em: agora.toISOString(), email_acesso_erro: null } : { email_acesso_erro: r.erro })
      .eq('id', vendaId)
  } catch {
    // anotar é bônus
  }
  if (!r.ok) console.error('[extrafix/email]', r.erro)
  return r
}

export async function primeiroAdmin(): Promise<{ id: string; email: string | null } | null> {
  const db = createTarefixAdmin()
  const { data: admins } = await db.from('admins').select('user_id').limit(1)
  const id = admins?.[0]?.user_id as string | undefined
  if (!id) return null
  const { data: dono } = await db.from('donos').select('email').eq('id', id).maybeSingle()
  return { id, email: (dono?.email as string | undefined) ?? null }
}

/**
 * Pagamento conferido: libera sozinho. Se não der (erro ao criar a conta),
 * a compra fica pendente "Paga" e o admin aprova no painel com um toque.
 */
export async function liberarCompraPaga(id: string, origem: string = SITE, buscar: Buscar = fetch, agora = new Date()): Promise<'liberada' | 'teste' | 'manual'> {
  const db = createTarefixAdmin()
  const { data: v } = await db
    .from('vendas')
    .select('id, nome, email, empresa, status, simulado, valor_centavos, implantacao, pago_metodo, pago_parcelas')
    .eq('id', id)
    .eq('produto', 'extrafix')
    .maybeSingle()
  if (!v || v.status !== 'pendente') return 'manual'
  const reais = reaisDeCentavos(v.valor_centavos as number)
  const forma = rotuloMetodo(v.pago_metodo as string | null, v.pago_parcelas as number | null)
  const url = '/admin/vendas/pagamentos#compras-extrafix'
  const cfg = await lerConfigExtrafix()
  const admin = await primeiroAdmin()

  if (v.simulado) {
    let enviado = false
    if (admin?.email) {
      const r = await entregarAcessoPorEmail(id, { nome: 'Carlos', email: 'comprador@exemplo.com', senha: 'Exemplo-2468', site: origem, implantacao: (v.implantacao as Implantacao) ?? 'ao-vivo', linkGravacao: cfg.video, teste: true, para: admin.email }, buscar, agora)
      enviado = r.ok
    }
    await avisarAdminTarefix(`Extrafix pago [teste]: ${v.empresa} · ${reais} · ${forma}.`, {
      titulo: '💰 Extrafix pago [teste]',
      corpo: `${v.empresa} · ${reais} · ${forma}. Teste: nenhuma conta criada.${enviado ? ' O e-mail de exemplo foi para você.' : ' O e-mail de exemplo não saiu: veja no painel.'}`,
      url,
      icone: ICONE_EXTRAFIX,
      tag: `extrafix-pago:${id}`,
    })
    return 'teste'
  }

  const r = admin ? await aprovarCompraExtrafix(admin.id, id, agora) : ({ ok: false, erro: 'nenhum admin cadastrado' } as const)
  if (!r.ok) {
    await avisarAdminTarefix(`Extrafix pago: ${v.empresa} · ${reais} · ${forma}. Não consegui liberar sozinho (${r.erro}). Aprove no painel.`, {
      titulo: '💰 Extrafix pago: aprove no painel',
      corpo: `${v.empresa} · ${reais} · ${forma}. Não consegui liberar sozinho (${r.erro}). Toque para aprovar.`,
      url,
      icone: ICONE_EXTRAFIX,
      tag: `extrafix-pago:${id}`,
    })
    return 'manual'
  }
  await db.from('vendas').update({ liberada_auto: true }).eq('id', id)
  const e = await entregarAcessoPorEmail(id, { nome: r.nome, email: r.email, senha: r.senha, site: origem, implantacao: r.implantacao, linkGravacao: cfg.video }, buscar, agora)
  // liberado e com o login entregue: o push "💰 Venda" do Demôi Fire já conta
  if (e.ok) return 'liberada'
  await avisarAdminTarefix(`Extrafix vendido e liberado: ${v.empresa} · ${reais} · ${forma}.`, {
    titulo: '⚠️ Extrafix vendido: mande o acesso',
    corpo: e.ok ? `${reais} · ${forma}. Conta criada e login enviado por e-mail.` : `${reais} · ${forma}. Conta criada, mas o e-mail falhou: toque para mandar o acesso no WhatsApp.`,
    url,
    icone: ICONE_EXTRAFIX,
    tag: `extrafix-pago:${id}`,
  })
  return 'liberada'
}
