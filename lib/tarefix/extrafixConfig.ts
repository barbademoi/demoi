import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { tarefixPaymentConfig } from '@/lib/tarefixModulo/config'
import { limparTag } from '@/lib/tarefix/infinitepay'

/**
 * Configuração do Extrafix que o admin edita no painel de Acessos: o link da
 * gravação da implantação, a InfiniteTag do checkout (Pix e cartão) e a chave
 * Pix de reserva (o QR sai com o valor certo pela data).
 * Sem chave cadastrada, vale a do ambiente (a mesma do Tarefix), se houver.
 * Só o servidor usa este módulo.
 */
export type ConfigExtrafix = {
  video: string | null
  pix: { chave: string; nome: string; cidade: string }
  /** link de cobrança do Tarefix (reserva quando não há chave) */
  linkPagamento: string
  /** link de pagamento no cartão (vazio = botão escondido) */
  linkCartao: string
  /** InfiniteTag (sem $) do checkout da InfinitePay; vazio = sem checkout */
  infinitepay: string
  /** último erro ao abrir o checkout */
  checkoutErro: { texto: string; em: string } | null
}

export async function lerConfigExtrafix(): Promise<ConfigExtrafix> {
  const pay = tarefixPaymentConfig()
  let linha: {
    video_implantacao?: string | null
    pix_chave?: string | null
    pix_nome?: string | null
    pix_cidade?: string | null
    link_cartao?: string | null
    infinitepay_tag?: string | null
    checkout_erro?: string | null
    checkout_erro_em?: string | null
  } | null = null
  try {
    const { data } = await createTarefixAdmin().from('extrafix_config').select('*').eq('id', 1).maybeSingle()
    linha = data
  } catch {
    linha = null
  }
  return {
    video: linha?.video_implantacao?.trim() || null,
    pix: {
      chave: linha?.pix_chave?.trim() || pay.pixKey,
      nome: linha?.pix_nome?.trim() || pay.pixReceiver,
      cidade: linha?.pix_cidade?.trim() || 'SAO PAULO',
    },
    linkPagamento: pay.pixPaymentUrl,
    linkCartao: /^https:\/\//.test(linha?.link_cartao?.trim() ?? '') ? (linha?.link_cartao?.trim() as string) : '',
    infinitepay: limparTag(linha?.infinitepay_tag),
    checkoutErro: linha?.checkout_erro && linha.checkout_erro_em ? { texto: linha.checkout_erro, em: linha.checkout_erro_em } : null,
  }
}

export async function salvarConfigExtrafix(c: { video?: string | null; pix_chave?: string | null; pix_nome?: string | null; pix_cidade?: string | null; link_cartao?: string | null; infinitepay_tag?: string | null }) {
  const linha: Record<string, string | null> = {}
  for (const [k, v] of Object.entries({ video_implantacao: c.video, pix_chave: c.pix_chave, pix_nome: c.pix_nome, pix_cidade: c.pix_cidade, link_cartao: c.link_cartao })) {
    if (v !== undefined) linha[k] = (v ?? '').trim().slice(0, 500) || null
  }
  // tag nova: o erro antigo do checkout deixa de valer
  if (c.infinitepay_tag !== undefined) Object.assign(linha, { infinitepay_tag: limparTag(c.infinitepay_tag) || null, checkout_erro: null, checkout_erro_em: null })
  const { error } = await createTarefixAdmin()
    .from('extrafix_config')
    .upsert({ id: 1, ...linha, atualizado_em: new Date().toISOString() })
  return error ? { ok: false as const, erro: 'Não consegui salvar.' } : { ok: true as const }
}
