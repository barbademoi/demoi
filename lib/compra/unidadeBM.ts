/**
 * CHECKOUT PRÓPRIO · unidade extra do BarberMeta (R$ 67 por ano).
 *
 * Mais uma barbearia no mesmo login: o pedido nasce na conta logada
 * (validarPedidoCompra), aqui ganha o preço e as conferências da conta, e a
 * liberação cria a unidade (ou soma 1 ano na que já existe). A troca de
 * unidade, a lista e o vínculo pelo admin ficam em lib/unidadesBM.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avaliarAcesso } from '@/lib/assinatura/acesso'
import { hojeSP } from '@/lib/tarefix/datas'
import { criarUnidadeBM, lerUnidadesBM, renovarUnidadeDoDonoBM } from '@/lib/unidadesBM/servidor'
import { LIMITE_UNIDADES_BM, PRECO_UNIDADE_BM, dataDaUnidade, ehDetalhesUnidadeBM, validadeDaUnidade, type DetalhesUnidadeBM } from '@/lib/unidadesBM/regras'
import type { PedidoLimpo } from './produtos'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

type ContaUnidadeBM = { id: string; email: string } | null

/** O pedido com o preço, o texto do checkout e o nome da unidade (renovação). */
export async function prepararUnidadeBM(
  dados: PedidoLimpo,
  conta: ContaUnidadeBM,
  agora = new Date(),
  sb: Db = createAdminClient()
): Promise<{ ok: true; dados: PedidoLimpo } | { ok: false; erro: string }> {
  const det = dados.detalhes
  if (!conta || !ehDetalhesUnidadeBM(det)) return { ok: false, erro: 'Pedido incompleto. Tente de novo.' }
  const { data: u } = await sb.from('usuarios').select('tipo_acesso, status_assinatura, valido_ate').eq('id', conta.id).maybeSingle()
  if (!u) return { ok: false, erro: 'A unidade extra é do BarberMeta: entre com a sua conta do BarberMeta.' }
  if (!avaliarAcesso(u, agora).liberado) return { ok: false, erro: 'Seu acesso ao BarberMeta venceu. Renove a conta primeiro e depois adicione a unidade.' }
  const lidas = await lerUnidadesBM(conta.id, sb, hojeSP(agora))
  if (!lidas.ok) return lidas
  if (det.acao === 'renovar') {
    const alvo = lidas.unidades.find((x) => x.id === det.barbearia_id)
    if (!alvo) return { ok: false, erro: 'Essa unidade não é da sua conta.' }
    if (alvo.principal) return { ok: false, erro: 'A barbearia principal segue o acesso da sua conta: não precisa renovar separado.' }
    if (!alvo.ate) return { ok: false, erro: `A unidade ${alvo.nome} não tem prazo: não precisa renovar.` }
    return {
      ok: true,
      dados: {
        ...dados,
        empresa: alvo.nome,
        centavos: PRECO_UNIDADE_BM,
        descricao: `BarberMeta · renovação da unidade ${alvo.nome} (1 ano)`.slice(0, 120),
        detalhes: { tipo: 'unidade-bm', acao: 'renovar', nome: alvo.nome, barbearia_id: alvo.id },
      },
    }
  }
  if (lidas.unidades.length >= LIMITE_UNIDADES_BM) return { ok: false, erro: `Sua conta já tem ${LIMITE_UNIDADES_BM} barbearias, o limite. Me chama no WhatsApp.` }
  return {
    ok: true,
    dados: {
      ...dados,
      centavos: PRECO_UNIDADE_BM,
      descricao: `BarberMeta · unidade ${det.nome} (1 ano)`.slice(0, 120),
      detalhes: { tipo: 'unidade-bm', acao: 'nova', nome: det.nome },
    },
  }
}

export type UnidadeBMLiberada = { acao: 'nova' | 'renovar'; nome: string; id: string; ate: string | null }

type VendaUnidadeBM = { id: string; email: string; user_id: string | null; detalhes?: unknown }

/**
 * Libera a unidade paga. A venda guarda o que já foi feito (`feito`, o id e a
 * validade): repetir a liberação devolve o mesmo resultado sem criar outra
 * barbearia nem somar outro ano.
 */
export async function liberarUnidadeBMCompra(
  v: VendaUnidadeBM,
  agora = new Date(),
  sb: Db = createAdminClient(),
  vendas: Db = createTarefixAdmin()
): Promise<{ ok: true; email: string; senha: null; jaTinhaConta: true; userId: string; unidadeBM: UnidadeBMLiberada } | { ok: false; erro: string }> {
  const det = ehDetalhesUnidadeBM(v.detalhes) ? v.detalhes : null
  if (!det) return { ok: false, erro: 'O pedido não diz qual unidade.' }
  const email = String(v.email).toLowerCase()
  let userId = v.user_id
  if (!userId) {
    const { data } = await sb.from('usuarios').select('id').eq('email', email).maybeSingle()
    userId = (data?.id as string | undefined) ?? null
  }
  if (!userId) return { ok: false, erro: 'Não achei a conta do BarberMeta desse e-mail.' }
  const pronto = (d: DetalhesUnidadeBM) => ({
    ok: true as const,
    email,
    senha: null,
    jaTinhaConta: true as const,
    userId: userId as string,
    unidadeBM: { acao: d.acao, nome: d.nome, id: String(d.barbearia_id), ate: d.ate ?? null },
  })
  if (det.feito && det.barbearia_id) return pronto(det)
  const hoje = hojeSP(agora)
  let feito: DetalhesUnidadeBM
  if (det.acao === 'renovar') {
    if (!det.barbearia_id) return { ok: false, erro: 'O pedido não diz qual unidade renovar.' }
    const r = await renovarUnidadeDoDonoBM(sb, { userId, barbeariaId: det.barbearia_id, hoje })
    if (!r.ok) return r
    feito = { ...det, nome: det.nome || r.nome, ate: r.ate, feito: true }
  } else {
    const r = await criarUnidadeBM(sb, { userId, nome: det.nome, ate: validadeDaUnidade(null, hoje), origem: 'compra', vendaId: v.id })
    if (!r.ok) return r
    feito = { ...det, nome: r.nome, barbearia_id: r.barbeariaId, ate: validadeDaUnidade(null, hoje), feito: true }
  }
  await vendas.from('vendas').update({ detalhes: feito }).eq('id', v.id)
  return pronto(feito)
}

/** O que a liberação fez (aviso do admin). */
export function oQueDaUnidadeBM(u: UnidadeBMLiberada): string {
  const ate = u.ate ? ` até ${dataDaUnidade(u.ate)}` : ''
  return u.acao === 'renovar' ? `Unidade ${u.nome} renovada${ate}.` : `Unidade "${u.nome}" criada no login dele${ate}.`
}
