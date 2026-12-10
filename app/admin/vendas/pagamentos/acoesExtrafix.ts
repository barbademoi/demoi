'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { aprovarCompraExtrafix, cancelarAcessoExtrafix, descartarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import { linkWhatsapp, mensagemAcessoExtrafix } from '@/lib/tarefix/extrafixCompraRegras'
import { lerConfigExtrafix, salvarConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { avisarGravacaoPronta } from '@/lib/tarefix/extrafixGravacao'
import { origemPublica, testarCheckoutExtrafix } from '@/lib/tarefix/extrafixCheckout'
import { limparTag } from '@/lib/tarefix/infinitepay'
import { entregarAcessoPorEmail } from '@/lib/tarefix/extrafixEntrega'
import { decifrarAcesso } from '@/lib/tarefix/extrafixCifra'
import { implantacaoSalva } from '@/lib/tarefix/extrafixLancamento'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'

type Erro = { ok: false; erro: string }

/** Só o admin da Demôi Fire (a página redireciona, mas a ação pode ser chamada direto). */
async function soAdmin(): Promise<{ userId: string } | Erro> {
  const { data: { user } } = await createClient().auth.getUser()
  if (!user || !(await usuarioEhAdminFire(user))) return { ok: false, erro: 'Só o administrador pode fazer isso.' }
  return { userId: user.id }
}

function atualizar() {
  revalidatePath('/admin/vendas', 'layout')
  revalidatePath('/v2/fire', 'layout')
}

function site(): string {
  const host = headers().get('host') ?? 'www.barbermeta.com.br'
  return `${host.includes('localhost') ? 'http' : 'https'}://${host}`
}

type Mensagem = { ok: true; mensagem: string; linkWhats: string; nome: string; senha: string | null; emailEnviado: boolean }

/** Aprova a compra (conta só Extrafix, 365 dias), manda o login por e-mail e devolve a mensagem pronta do WhatsApp. */
export async function aprovarCompraAcao(id: string): Promise<Mensagem | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await aprovarCompraExtrafix(a.userId, id)
  if (!r.ok) return r
  // a mensagem segue o horário do PEDIDO; com a gravação pronta, já vai o link
  const video = (await lerConfigExtrafix()).video
  const mensagem = mensagemAcessoExtrafix({ email: r.email, senha: r.senha, site: site(), implantacao: r.implantacao, linkGravacao: video })
  const e = await entregarAcessoPorEmail(id, { nome: r.nome, email: r.email, senha: r.senha, site: site(), implantacao: r.implantacao, linkGravacao: video })
  atualizar()
  return { ok: true, mensagem, linkWhats: linkWhatsapp(r.whatsapp, mensagem), nome: r.nome, senha: r.senha, emailEnviado: e.ok }
}

/** De novo a mensagem do acesso de uma compra liberada (para mandar no WhatsApp). */
export async function mensagemAcessoAcao(id: string): Promise<Mensagem | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const { data: v } = await createTarefixAdmin()
    .from('vendas')
    .select('nome, email, whatsapp, status, implantacao, comprado_em, criado_em, acesso_cifrado, email_acesso_em')
    .eq('id', id)
    .eq('produto', 'extrafix')
    .maybeSingle()
  if (!v || v.status !== 'liberada') return { ok: false, erro: 'Essa compra não está liberada.' }
  const acesso = decifrarAcesso(v.acesso_cifrado as string | null)
  const implantacao = implantacaoSalva(v.implantacao as string | null, new Date((v.comprado_em ?? v.criado_em) as string))
  const mensagem = mensagemAcessoExtrafix({ email: acesso?.email ?? String(v.email), senha: acesso?.senha ?? null, site: site(), implantacao, linkGravacao: (await lerConfigExtrafix()).video })
  return { ok: true, mensagem, linkWhats: linkWhatsapp(String(v.whatsapp), mensagem), nome: String(v.nome), senha: acesso?.senha ?? null, emailEnviado: Boolean(v.email_acesso_em) }
}

export async function descartarCompraAcao(id: string): Promise<{ ok: true } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await descartarCompraExtrafix(id, 'descartada no painel')
  atualizar()
  return r
}

/** Garantia: cancela o acesso (reembolso). */
export async function cancelarAcessoAcao(id: string): Promise<{ ok: true } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await cancelarAcessoExtrafix(id)
  atualizar()
  return r
}

/** Link da aula de como usar, InfiniteTag, link do cartão e chave Pix do Extrafix. Aula nova = avisa todos os compradores aprovados. */
export async function salvarConfigExtrafixAcao(c: { video: string; pix_chave: string; pix_nome: string; pix_cidade: string; link_cartao: string; infinitepay_tag: string }): Promise<{ ok: true; avisados: number } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const video = c.video.trim()
  if (video && !/^https?:\/\/\S+$/i.test(video)) return { ok: false, erro: 'O link do vídeo precisa começar com https://' }
  const cartao = c.link_cartao.trim()
  if (cartao && !/^https:\/\/\S+$/i.test(cartao)) return { ok: false, erro: 'O link do cartão precisa começar com https://' }
  const tag = c.infinitepay_tag.trim()
  if (tag && !limparTag(tag)) return { ok: false, erro: 'A InfiniteTag é o seu nome na InfinitePay, sem o $ (ex.: barbeariademoi).' }
  const r = await salvarConfigExtrafix(c)
  if (!r.ok) return r
  const avisados = video ? await avisarGravacaoPronta() : 0
  atualizar()
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true, avisados }
}

/** Cria um checkout de teste de R$ 1,00 (pedido "teste") para conferir a InfinitePay. */
export async function testarCheckoutAcao(): Promise<{ ok: true; url: string } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await testarCheckoutExtrafix(origemPublica(headers().get('host')))
  atualizar()
  return r
}
