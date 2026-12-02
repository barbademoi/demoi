import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { concederAcesso } from '@/lib/tarefix/acessos'
import { limparWhatsapp } from '@/lib/tarefixModulo/config'
import { avisarAdminTarefix } from '@/lib/tarefixModulo/liberacao'
import { EXTRAFIX_PRECO_CENTS, EXTRAFIX_PRECO_LABEL, validadeMaisUmAno } from '@/lib/tarefix/extrafix'

/**
 * Vendas avulsas do Tarefix (página /tarefix/comprar, divulgada no Instagram).
 * Pix conferido à mão: o pedido nasce "pendente"; o admin libera e a conta é
 * criada com senha provisória (ou ligada à conta que o e-mail já tinha).
 * Só o servidor usa este módulo.
 */

export type Venda = {
  id: string
  nome: string
  email: string
  whatsapp: string
  empresa: string
  payer_name: string | null
  status: 'pendente' | 'liberada' | 'recusada'
  motivo: string | null
  produto: Produto
  valor_centavos: number
  criado_em: string
  revisado_em: string | null
}

export type Produto = 'tarefix' | 'extrafix'
export type DadosPedido = { nome: string; email: string; whatsapp: string; empresa: string; payer?: string; site?: string }

const PRECO: Record<Produto, { cents: number; rotulo: string }> = {
  tarefix: { cents: 4700, rotulo: 'R$ 47' },
  extrafix: { cents: EXTRAFIX_PRECO_CENTS, rotulo: `${EXTRAFIX_PRECO_LABEL}/ano` },
}

export async function registrarPedido(d: DadosPedido, podeCadastrar: () => Promise<boolean>, produto: Produto = 'tarefix'): Promise<{ ok: true } | { ok: false; erro: string }> {
  if (d.site) return { ok: true } // campo-isca: robô "consegue", mas nada é gravado
  const nome = d.nome.trim().slice(0, 80)
  const email = d.email.trim().toLowerCase().slice(0, 160)
  const empresa = d.empresa.trim().slice(0, 80)
  const whatsapp = limparWhatsapp(d.whatsapp)
  const payer = (d.payer ?? '').trim().slice(0, 120)
  if (nome.length < 2) return { ok: false, erro: 'Diga o seu nome.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, erro: 'E-mail inválido.' }
  if (!whatsapp) return { ok: false, erro: 'Informe um WhatsApp válido, com DDD.' }
  if (empresa.length < 2) return { ok: false, erro: produto === 'extrafix' ? 'Informe o nome da barbearia.' : 'Informe o nome da empresa ou negócio.' }

  const db = createTarefixAdmin()
  // mesmo e-mail com pedido em aberto: não duplica
  const { data: aberto } = await db.from('vendas').select('id').eq('status', 'pendente').eq('email', email).eq('produto', produto).maybeSingle()
  if (aberto) return { ok: true }
  if (!(await podeCadastrar())) return { ok: false, erro: 'Muitos pedidos seguidos daqui. Tente de novo mais tarde.' }

  const { error } = await db.from('vendas').insert({ nome, email, whatsapp, empresa, payer_name: payer || null, status: 'pendente', produto, valor_centavos: PRECO[produto].cents })
  if (error) return { ok: false, erro: 'Não consegui registrar o pedido. Tente de novo.' }
  await avisarAdminTarefix(`Venda do ${produto === 'extrafix' ? 'Extrafix' : 'Tarefix'}: ${empresa} (${nome}) avisou o Pix de ${PRECO[produto].rotulo}`)
  return { ok: true }
}

export async function listarVendas(): Promise<Venda[]> {
  const { data } = await createTarefixAdmin().from('vendas').select('*').order('criado_em', { ascending: false }).limit(200)
  return (data ?? []) as Venda[]
}

export type ResultadoLiberacao =
  | { ok: true; email: string; senha: string | null; jaTinhaConta: boolean; nome: string; whatsapp: string; produto: Produto }
  | { ok: false; erro: string }

/**
 * Pix conferido: cria a conta e marca a venda como liberada.
 * - Tarefix: a conta nasce com o Tarefix.
 * - Extrafix: a conta nasce só com o Extrafix (sem tarefas), válida por 1 ano.
 *   Se o e-mail já é dono (ex.: já usa o Tarefix), só liga o Extrafix na
 *   empresa dele (ou renova mais 1 ano).
 */
export async function liberarVenda(adminId: string, id: string): Promise<ResultadoLiberacao> {
  const db = createTarefixAdmin()
  const { data: v } = await db.from('vendas').select('*').eq('id', id).maybeSingle()
  if (!v) return { ok: false, erro: 'Pedido não encontrado.' }
  if (v.status !== 'pendente') return { ok: false, erro: 'Este pedido já foi decidido.' }
  const email = String(v.email).toLowerCase()
  const produto: Produto = v.produto === 'extrafix' ? 'extrafix' : 'tarefix'
  let resultado: { email: string; senha: string | null; jaTinhaConta: boolean }
  if (produto === 'extrafix') {
    const { data: jaDono } = await db.from('donos').select('id, empresa_id').eq('email', email).maybeSingle()
    if (jaDono) {
      const { data: emp } = await db.from('empresas').select('extrafix_ate').eq('id', jaDono.empresa_id).maybeSingle()
      const { error } = await db.from('empresas').update({ extrafix: true, extrafix_ate: validadeMaisUmAno(emp?.extrafix_ate ?? null) }).eq('id', jaDono.empresa_id)
      if (error) return { ok: false, erro: 'Não consegui ligar o Extrafix na empresa dele.' }
      resultado = { email, senha: null, jaTinhaConta: true }
    } else {
      const r = await concederAcesso(adminId, { nome: v.nome, email, empresa: v.empresa }, { tarefix: false, extrafix: true, extrafix_ate: validadeMaisUmAno(null) })
      if (!r.ok) return r
      resultado = r
    }
  } else {
    const r = await concederAcesso(adminId, { nome: v.nome, email: v.email, empresa: v.empresa })
    if (!r.ok) return r
    resultado = r
  }
  const { data: dono } = await db.from('donos').select('id').eq('email', email).maybeSingle()
  await db.from('vendas').update({ status: 'liberada', revisado_em: new Date().toISOString(), user_id: dono?.id ?? null }).eq('id', id)
  return { ok: true, email: resultado.email, senha: resultado.senha, jaTinhaConta: resultado.jaTinhaConta, nome: v.nome, whatsapp: v.whatsapp, produto }
}

export async function recusarVenda(id: string, motivo: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  const m = motivo.trim().slice(0, 240)
  if (m.length < 3) return { ok: false, erro: 'Informe o motivo.' }
  const { error } = await createTarefixAdmin().from('vendas').update({ status: 'recusada', motivo: m, revisado_em: new Date().toISOString() }).eq('id', id).eq('status', 'pendente')
  return error ? { ok: false, erro: 'Não consegui recusar.' } : { ok: true }
}

/** Texto pronto para mandar o acesso no WhatsApp. */
export function mensagemAcesso(d: { nome: string; email: string; senha: string | null; site: string; produto?: Produto; jaTinhaConta?: boolean }): string {
  const primeiro = d.nome.split(' ')[0]
  if (d.produto === 'extrafix') {
    return [
      `Olá, ${primeiro}! Seu Extrafix foi liberado ✅`,
      '',
      `Entre em: ${d.site}/extrafix/entrar`,
      `E-mail: ${d.email}`,
      d.senha ? `Senha provisória: ${d.senha}` : 'Senha: a mesma que você já usa (esse e-mail já tinha conta).',
      '',
      'Primeiros passos: 1) cadastre seus serviços e produtos no Catálogo, com preço e comissão; 2) cadastre os barbeiros em Equipe e mande o link de cada um; 3) monte o plano de cada barbeiro e escolha o nível juntos.',
      d.senha ? 'Depois de entrar, troque a senha em Ajustes → Conta.' : '',
      'Seu acesso vale por 1 ano. Qualquer dúvida, é só chamar aqui!',
    ]
      .filter((l, i, a) => !(l === '' && a[i - 1] === ''))
      .join('\n')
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
