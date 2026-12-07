import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avaliarAcesso } from '@/lib/assinatura/acesso'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { ITEM, descricaoDoCombo, limparItens, nomeDoCombo, precoDoCombo, type DetalhesCombo, type ItemCombo } from './combo'
import type { PedidoLimpo } from './produtos'

/**
 * COMBOS DE APPS · o que a conta logada pode comprar e o valor do pedido.
 * Só o servidor usa este módulo (a liberação mora em lib/compra/liberar).
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any
type Conta = { id?: string | null; email: string } | null

export type SituacaoApps = {
  /** o que dá para comprar agora (na ordem de sempre) */
  disponiveis: ItemCombo[]
  /** o que a conta já tem */
  tem: ItemCombo[]
  /** tem cadastro no BarberMeta (a Brindoleta só existe dentro dele) */
  clienteBarbermeta: boolean
  /** o BarberMeta está vencido: renova em /comprar, não aqui */
  barbermetaVencido: boolean
  /** a barbearia do BarberMeta (para a Brindoleta) */
  barbeariaId: string | null
}

/**
 * O que a conta tem e o que pode comprar. Erro de leitura conta como "tem":
 * melhor não vender do que cobrar de novo por algo que a pessoa já paga.
 */
export async function situacaoDosApps(conta: Conta, agora: Date = new Date(), bm: Db = createAdminClient(), tf: Db = createTarefixAdmin()): Promise<SituacaoApps> {
  const vazio: SituacaoApps = { disponiveis: [], tem: [], clienteBarbermeta: false, barbermetaVencido: false, barbeariaId: null }
  if (!conta?.email) return vazio
  const email = conta.email.toLowerCase()
  const hoje = hojeSP(agora)

  const porId = conta.id ? await bm.from('usuarios').select('barbearia_id, tipo_acesso, status_assinatura, valido_ate').eq('id', conta.id).maybeSingle() : { data: null, error: null }
  const u = porId.data ?? (porId.error ? null : (await bm.from('usuarios').select('barbearia_id, tipo_acesso, status_assinatura, valido_ate').eq('email', email).maybeSingle()).data)
  if (porId.error) return vazio
  const donoPorId = conta.id ? await tf.from('donos').select('empresa_id').eq('id', conta.id).maybeSingle() : { data: null, error: null }
  const dono = donoPorId.data ?? (donoPorId.error ? null : (await tf.from('donos').select('empresa_id').eq('email', email).maybeSingle()).data)
  if (donoPorId.error) return vazio
  const emp = dono ? await tf.from('empresas').select('*').eq('id', dono.empresa_id).maybeSingle() : { data: null, error: null }
  if (emp.error) return vazio

  const clienteBarbermeta = Boolean(u)
  const barbermeta = u ? avaliarAcesso(u, agora).liberado : false
  const ativa = Boolean(emp.data) && emp.data.ativo !== false
  const tarefix = ativa && tarefixLiberado(emp.data, hoje)
  const extrafix = ativa && extrafixLiberado(emp.data, hoje)
  const barbeariaId = (u?.barbearia_id as string | null | undefined) ?? null
  let brindoleta = false
  if (u && barbeariaId) {
    const r = await bm.rpc('brindoleta_liberada', { p_barbearia_id: barbeariaId })
    brindoleta = r.error ? true : r.data === true
  }

  const tem: ItemCombo[] = []
  const disponiveis: ItemCombo[] = []
  // o BarberMeta vencido renova pela página dele (mais 1 ano a partir do vencimento)
  if (barbermeta) tem.push('barbermeta')
  else if (!clienteBarbermeta) disponiveis.push('barbermeta')
  ;(tarefix ? tem : disponiveis).push('tarefix')
  ;(extrafix ? tem : disponiveis).push('extrafix')
  // a Brindoleta mora dentro do BarberMeta: só para quem tem a conta dele
  if (brindoleta) tem.push('brindoleta')
  else if (barbermeta) disponiveis.push('brindoleta')
  return { disponiveis: limparItens(disponiveis), tem, clienteBarbermeta, barbermetaVencido: clienteBarbermeta && !barbermeta, barbeariaId }
}

/** Confere o combo na conta e calcula o valor (o navegador não escolhe o preço). */
export async function prepararCombo(dados: PedidoLimpo, conta: Conta, agora: Date = new Date(), bm?: Db, tf?: Db): Promise<{ ok: true; dados: PedidoLimpo } | { ok: false; erro: string }> {
  const det = dados.detalhes as DetalhesCombo | undefined
  const itens = limparItens(det?.itens)
  if (!itens.length) return { ok: false, erro: 'Escolha pelo menos um app.' }
  const s = await situacaoDosApps(conta ?? { email: dados.email }, agora, bm, tf)
  const ja = itens.find((i) => s.tem.includes(i))
  if (ja) return { ok: false, erro: `Sua conta já tem o ${ITEM[ja].nome}. Tire ele da lista.` }
  if (itens.includes('barbermeta') && s.barbermetaVencido) return { ok: false, erro: 'Seu BarberMeta venceu: renove pela página dele e depois volte aqui.' }
  const fora = itens.find((i) => !s.disponiveis.includes(i))
  if (fora) return { ok: false, erro: fora === 'brindoleta' ? 'A Brindoleta funciona dentro do BarberMeta: leve o BarberMeta junto (ela já vem nele).' : `O ${ITEM[fora].nome} não está disponível para a sua conta.` }
  const preco = precoDoCombo(itens)
  return {
    ok: true,
    dados: { ...dados, centavos: preco.centavos, descricao: descricaoDoCombo(itens), empresa: dados.empresa || nomeDoCombo(itens), detalhes: { tipo: 'combo', itens } },
  }
}
