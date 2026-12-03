'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { donoOuErro } from '@/lib/tarefix/dono'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { aprovarCompraExtrafix, cancelarAcessoExtrafix, descartarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import { linkWhatsapp, mensagemAcessoExtrafix } from '@/lib/tarefix/extrafixCompraRegras'
import { lerConfigExtrafix, salvarConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { avisarGravacaoPronta } from '@/lib/tarefix/extrafixGravacao'
import { origemPublica, testarCheckoutExtrafix } from '@/lib/tarefix/extrafixCheckout'
import { limparTag } from '@/lib/tarefix/infinitepay'

type Erro = { ok: false; erro: string }

async function soAdmin(): Promise<{ userId: string } | Erro> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!(await ehAdmin(s.userId))) return { ok: false, erro: 'Só o administrador pode fazer isso.' }
  return { userId: s.userId }
}

function site(): string {
  const host = headers().get('host') ?? 'www.barbermeta.com.br'
  return `${host.includes('localhost') ? 'http' : 'https'}://${host}`
}

/** Aprova a compra (conta só Extrafix, 365 dias) e devolve a mensagem pronta do WhatsApp. */
export async function aprovarCompraAcao(id: string): Promise<{ ok: true; mensagem: string; linkWhats: string; nome: string; senha: string | null } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await aprovarCompraExtrafix(a.userId, id)
  if (!r.ok) return r
  // a mensagem segue o horário do PEDIDO; com a gravação pronta, já vai o link
  const mensagem = mensagemAcessoExtrafix({ email: r.email, senha: r.senha, site: site(), implantacao: r.implantacao, linkGravacao: (await lerConfigExtrafix()).video })
  revalidatePath('/tarefix/painel/acessos')
  return { ok: true, mensagem, linkWhats: linkWhatsapp(r.whatsapp, mensagem), nome: r.nome, senha: r.senha }
}

export async function descartarCompraAcao(id: string): Promise<{ ok: true } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await descartarCompraExtrafix(id, 'descartada no painel')
  revalidatePath('/tarefix/painel/acessos')
  return r
}

/** Garantia: cancela o acesso (reembolso). */
export async function cancelarAcessoAcao(id: string): Promise<{ ok: true } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await cancelarAcessoExtrafix(id)
  revalidatePath('/tarefix/painel/acessos')
  return r
}

/** Link da gravação, InfiniteTag, link do cartão e chave Pix do Extrafix. Gravação nova = avisa quem comprou depois das 8h de segunda. */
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
  revalidatePath('/tarefix/painel/acessos')
  revalidatePath('/tarefix/painel', 'layout')
  return { ok: true, avisados }
}

/** Cria um checkout de teste de R$ 1,00 (pedido "teste") para conferir a InfinitePay. */
export async function testarCheckoutAcao(): Promise<{ ok: true; url: string } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await testarCheckoutExtrafix(origemPublica(headers().get('host')))
  revalidatePath('/tarefix/painel/acessos')
  return r
}
