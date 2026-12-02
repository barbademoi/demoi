'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { donoOuErro } from '@/lib/tarefix/dono'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { aprovarCompraExtrafix, descartarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import { linkWhatsapp, mensagemAcessoExtrafix } from '@/lib/tarefix/extrafixCompraRegras'
import { salvarConfigExtrafix } from '@/lib/tarefix/extrafixConfig'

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

/** Aprova a compra (cria a conta só Extrafix, 365 dias) e devolve a mensagem pronta do WhatsApp. */
export async function aprovarCompraAcao(id: string): Promise<{ ok: true; mensagem: string; linkWhats: string; nome: string; senha: string | null } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const r = await aprovarCompraExtrafix(a.userId, id)
  if (!r.ok) return r
  const mensagem = mensagemAcessoExtrafix({ nome: r.nome, email: r.email, senha: r.senha, site: site(), implantacao: r.implantacao, fimDoAcesso: r.fimDoAcesso })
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

/** Link da gravação da implantação e a chave Pix do Extrafix. */
export async function salvarConfigExtrafixAcao(c: { video: string; pix_chave: string; pix_nome: string; pix_cidade: string }): Promise<{ ok: true } | Erro> {
  const a = await soAdmin()
  if ('ok' in a) return a
  const video = c.video.trim()
  if (video && !/^https?:\/\/\S+$/i.test(video)) return { ok: false, erro: 'O link do vídeo precisa começar com https://' }
  const r = await salvarConfigExtrafix(c)
  revalidatePath('/tarefix/painel/acessos')
  revalidatePath('/tarefix/painel', 'layout')
  return r
}
