import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { aprovarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import { mensagemAcessoExtrafix } from '@/lib/tarefix/extrafixCompraRegras'
import type { Implantacao } from '@/lib/tarefix/extrafixLancamento'
import { liberarPedidoCompra, type Liberado } from '@/lib/compra/liberar'
import { ehProdutoCompra } from '@/lib/compra/produtos'

/**
 * Vendas pelo site (Tarefix, unidade extra, BarberMeta, Plus e Extrafix): a lista do painel
 * do admin e a liberação à mão (quando o pagamento não liberou sozinho).
 * Os pedidos nascem no checkout próprio (lib/compra) e no do Extrafix.
 * Só o servidor usa este módulo.
 */

export type Venda = {
  id: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  payer_name: string | null
  status: 'pendente' | 'liberada' | 'recusada' | 'reembolsada'
  motivo: string | null
  produto: Produto
  valor_centavos: number
  criado_em: string
  revisado_em: string | null
  forma_pagamento?: string | null
  pago_em?: string | null
  pago_metodo?: string | null
  pago_parcelas?: number | null
  liberada_auto?: boolean | null
  email_acesso_em?: string | null
  email_acesso_erro?: string | null
  /** unidade extra: o que foi comprado (nova, renovar ou app) */
  detalhes?: { tipo?: 'nova' | 'renovar' | 'app' | 'combo' | 'unidade-bm'; unidade?: string; oferta?: 'tarefix' | 'extrafix'; itens?: string[]; acao?: 'nova' | 'renovar'; nome?: string } | null
}

export type Produto = 'tarefix' | 'extrafix' | 'barbermeta' | 'plus' | 'unidade' | 'combo' | 'unidade-bm'

export async function listarVendas(): Promise<Venda[]> {
  // produto avulso (consultoria, mentoria) não tem acesso para liberar: fica só em /admin/vendas
  const { data } = await createTarefixAdmin().from('vendas').select('*').neq('produto', 'avulso').order('criado_em', { ascending: false }).limit(200)
  return (data ?? []) as Venda[]
}

export type ResultadoLiberacao =
  | { ok: true; email: string; senha: string | null; jaTinhaConta: boolean; nome: string; whatsapp: string; produto: Produto; implantacao?: Implantacao; fimDoAcesso?: string; compra?: Liberado & { empresa: string } }
  | { ok: false; erro: string }

/**
 * Pagamento conferido pelo admin: cria a conta e marca a venda como liberada.
 * - Tarefix, BarberMeta e Plus: a mesma liberação do checkout próprio
 *   (lib/compra/liberar).
 * - Extrafix: a conta nasce só com o Extrafix (sem tarefas), válida por 1 ano.
 *   Se o e-mail já é dono (ex.: já usa o Tarefix), só liga o Extrafix na
 *   empresa dele (ou renova mais 1 ano).
 */
export async function liberarVenda(adminId: string, id: string): Promise<ResultadoLiberacao> {
  const db = createTarefixAdmin()
  const { data: v } = await db.from('vendas').select('*').eq('id', id).maybeSingle()
  if (!v) return { ok: false, erro: 'Pedido não encontrado.' }
  if (v.status !== 'pendente') return { ok: false, erro: 'Este pedido já foi decidido.' }
  if (v.produto === 'avulso') return { ok: false, erro: 'Produto avulso não tem acesso para liberar: veja em Minhas vendas.' }
  // Tarefix, BarberMeta e Plus: a mesma liberação do checkout próprio
  if (ehProdutoCompra(v.produto)) {
    const r = await liberarPedidoCompra(adminId, id)
    if (!r.ok) return r
    const { ok: _ok, produto: p, nome, whatsapp, ...compra } = r
    void _ok
    return { ok: true, email: r.email, senha: r.senha, jaTinhaConta: r.jaTinhaConta, nome, whatsapp, produto: p, compra }
  }
  // Extrafix: a mesma aprovação do painel de Acessos (conta só Extrafix, 365 dias)
  const r = await aprovarCompraExtrafix(adminId, id)
  if (!r.ok) return r
  return { ok: true, email: r.email, senha: r.senha, jaTinhaConta: r.jaTinhaConta, nome: r.nome, whatsapp: r.whatsapp, produto: 'extrafix', implantacao: r.implantacao, fimDoAcesso: r.fimDoAcesso }
}

export async function recusarVenda(id: string, motivo: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const m = motivo.trim().slice(0, 240)
  if (m.length < 3) return { ok: false, erro: 'Informe o motivo.' }
  const { error } = await createTarefixAdmin().from('vendas').update({ status: 'recusada', motivo: m, revisado_em: new Date().toISOString() }).eq('id', id).eq('status', 'pendente')
  return error ? { ok: false, erro: 'Não consegui recusar.' } : { ok: true }
}

/** Texto pronto para mandar o acesso no WhatsApp. */
export function mensagemAcesso(d: { nome: string; email: string; senha: string | null; site: string; produto?: Produto; jaTinhaConta?: boolean; implantacao?: Implantacao; fimDoAcesso?: string; linkGravacao?: string | null }): string {
  const primeiro = d.nome.split(' ')[0]
  if (d.produto === 'extrafix') {
    return mensagemAcessoExtrafix({ nome: d.nome, email: d.email, senha: d.senha, site: d.site, implantacao: d.implantacao ?? 'gravacao', linkGravacao: d.linkGravacao })
  }
  return [
    `Olá, ${primeiro}! Seu Tarefix foi liberado ✅`,
    '',
    `Entre em: ${d.site}/tarefix/entrar`,
    `E-mail: ${d.email}`,
    d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).',
    '',
    d.senha ? 'Depois de entrar, troque a senha em Ajustes → Conta.' : '',
    'No celular, use "Adicionar à tela de início" para ter o ícone do Tarefix. Qualquer dúvida, é só chamar aqui!',
  ]
    .filter((l, i, a) => !(l === '' && a[i - 1] === ''))
    .join('\n')
}
