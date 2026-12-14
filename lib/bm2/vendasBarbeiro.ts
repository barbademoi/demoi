/**
 * BARBERMETA 2.0 · vender pelo link do barbeiro (/b2/<codigo>/vendas).
 *
 * Com o Turbo ligado, o barbeiro vende com um toque no próprio link do 2.0:
 * os extras e os produtos do plano de vendas, os pontos da campanha que não
 * são venda (cliente novo, assinatura) e o bônus de assinaturas. As vendas
 * são as mesmas do app de vendas (plano_vendas_registros): viram pontos na
 * campanha e o relatório do sistema confere depois.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { carregarPlano } from '@/lib/tarefix/planoVendas'
import { hojeSP } from '@/lib/tarefix/datas'
import type { PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { carregarBaseBarbeiro, type BaseBarbeiro } from './ferramentas'
import { pontosDaCampanhaDoColaborador, vendedorDoBarbeiro } from './turboServidor'

export type VendedorB2 = {
  base: BaseBarbeiro
  empresa: { id: string; push_tipos?: unknown }
  colaboradorId: string
  nome: string
}

/** O barbeiro do link, com o Turbo ligado e casado com um vendedor. */
export async function vendedorDoLink(codigo: string): Promise<{ ok: true; v: VendedorB2 } | { ok: false; erro: string; base?: BaseBarbeiro }> {
  const r = await carregarBaseBarbeiro(createAdminClient(), codigo)
  if (r.tipo !== 'ok') return { ok: false, erro: 'Link não encontrado.' }
  const base = r.base
  const v = await vendedorDoBarbeiro(base.barbearia.id, base.eu.id)
  if (!v) return { ok: false, erro: 'O Turbo de Vendas não está ligado para você.', base }
  const { data: emp } = await createTarefixAdmin().from('empresas').select('id, push_tipos').eq('id', v.empresaId).maybeSingle()
  return { ok: true, v: { base, empresa: (emp as VendedorB2['empresa'] | null) ?? { id: v.empresaId }, colaboradorId: v.colaboradorId, nome: base.eu.nome || v.nome } }
}

/** O plano de vendas do barbeiro (com os pontos da campanha e o bônus). */
export async function planoDoVendedor(v: VendedorB2): Promise<PlanoTela | null> {
  const hoje = hojeSP()
  const plano = await carregarPlano(v.colaboradorId, hoje, createTarefixAdmin(), v.empresa.id)
  if (!plano) return null
  try {
    plano.pontos = await pontosDaCampanhaDoColaborador(v.empresa.id, v.colaboradorId, hoje)
  } catch (e) {
    console.error('[b2 vendas] pontos da campanha:', e)
  }
  return plano
}

/**
 * Comissão de PRODUTOS já conferida com o relatório do sistema, no período
 * (para dividir a comissão do mês em serviços e produtos na tela do barbeiro).
 * Conta as vendas de produto que já existiam quando o relatório foi salvo
 * (`conferidoEm`), de dias antes dele ou vindas do próprio relatório. O que
 * foi marcado depois só entra no próximo relatório. Sem Turbo: null.
 */
export async function produtosConferidos(
  barbeariaId: string,
  barbeiroId: string,
  inicio: string,
  fim: string,
  conferidoEm: string,
): Promise<{ vendas: number; comissao: number } | null> {
  const v = await vendedorDoBarbeiro(barbeariaId, barbeiroId)
  if (!v) return null
  const tf = createTarefixAdmin()
  const { data: itens } = await tf.from('plano_vendas_itens').select('id').eq('colaborador_id', v.colaboradorId).eq('natureza', 'produto')
  const ids = ((itens ?? []) as { id: string }[]).map((i) => i.id)
  if (!ids.length) return { vendas: 0, comissao: 0 }
  const { data: regs } = await tf
    .from('plano_vendas_registros')
    .select('data, criado_em, comissao, pelo_sistema')
    .eq('colaborador_id', v.colaboradorId)
    .in('item_id', ids)
    .gte('data', inicio)
    .lte('data', fim)
  // o relatório salvo leva uns segundos para conferir as vendas: 5 minutos de folga
  const limite = new Date(new Date(conferidoEm).getTime() + 5 * 60_000).toISOString()
  const diaDoRelatorio = hojeSP(new Date(conferidoEm))
  const conferidas = ((regs ?? []) as { data: string; criado_em: string | null; comissao: number | string | null; pelo_sistema: boolean | null }[]).filter(
    (r) => (r.criado_em ?? '') <= limite && (r.data < diaDoRelatorio || r.pelo_sistema === true),
  )
  return { vendas: conferidas.length, comissao: Math.round(conferidas.reduce((n, r) => n + (Number(r.comissao) || 0), 0) * 100) / 100 }
}
