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
