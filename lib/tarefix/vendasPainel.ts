import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { estaMudo } from '@/lib/tarefix/push'
import { anoMesDe, fimDoMes, FUSO } from '@/lib/tarefix/datas'
import type { ConfigPlano, ItemPlano } from '@/lib/tarefix/planoVendasRegras'
import { montarVendasDia, montarVendasMes, type ColabVendas, type RegistroVenda, type VendasDia, type VendasMes } from '@/lib/tarefix/vendasPainelRegras'

export * from '@/lib/tarefix/vendasPainelRegras'

/** Carrega os dados do plano de vendas da empresa (só para o dono, já validado). */

const fmtHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' })

async function base(empresaId: string, anoMes: string) {
  const db = createTarefixAdmin()
  const [{ data: colabs }, { data: itens }, { data: cfgs }, { data: regs }, { data: insc }] = await Promise.all([
    db.from('colaboradores').select('id, nome, foto_url').eq('empresa_id', empresaId).eq('ativo', true).eq('eh_dono', false).order('nome'),
    db.from('plano_vendas_itens').select('*').eq('empresa_id', empresaId),
    db.from('plano_vendas_config').select('*').eq('empresa_id', empresaId),
    db.from('plano_vendas_registros').select('id, colaborador_id, item_id, data, criado_em').eq('empresa_id', empresaId).gte('data', `${anoMes}-01`).lte('data', fimDoMes(anoMes)),
    db.from('push_inscricoes').select('colaborador_id, ultimo_enviado_em, ultimo_recebido_em').eq('empresa_id', empresaId).not('colaborador_id', 'is', null),
  ])
  const comAvisos = new Set((insc ?? []).map((i) => i.colaborador_id as string))
  // mudo = todos os aparelhos dele pararam de confirmar
  const mudos = new Set(Array.from(comAvisos).filter((id) => (insc ?? []).filter((i) => i.colaborador_id === id).every((i) => estaMudo(i))))
  return { db, colabs: ((colabs ?? []) as ColabVendas[]).map((c) => ({ ...c, avisos: comAvisos.has(c.id), avisosMudos: mudos.has(c.id) })), itens: (itens ?? []) as ItemPlano[], cfgs: (cfgs ?? []) as ConfigPlano[], regs: (regs ?? []) as RegistroVenda[] }
}

export async function carregarVendasDia(empresaId: string, dia: string): Promise<VendasDia> {
  const { db, colabs, itens, cfgs, regs } = await base(empresaId, anoMesDe(dia))
  const { data: folgas } = await db.from('folgas').select('colaborador_id').eq('empresa_id', empresaId).eq('data', dia)
  return montarVendasDia(colabs, itens, cfgs, regs, (folgas ?? []).map((f) => f.colaborador_id), dia, (iso) => fmtHora.format(new Date(iso)))
}

export async function carregarVendasMes(empresaId: string, anoMes: string, ate: string): Promise<VendasMes> {
  const { colabs, itens, cfgs, regs } = await base(empresaId, anoMes)
  return montarVendasMes(colabs, itens, cfgs, regs, anoMes, ate)
}

/** A empresa usa plano de vendas? (algum item cadastrado) */
export async function temPlanoVendas(empresaId: string): Promise<boolean> {
  const { count } = await createTarefixAdmin().from('plano_vendas_itens').select('*', { count: 'exact', head: true }).eq('empresa_id', empresaId)
  return (count ?? 0) > 0
}
