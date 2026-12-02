'use server'

import { donoOuErro } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { hojeSP } from '@/lib/tarefix/datas'
import { extrafixLiberado, ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { enviar, inscricoesDosDonos, paraMarca } from '@/lib/tarefix/push'
import { avisosDaVenda } from '@/lib/tarefix/planoVendas'
import { precoDe, valorDe, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Manda de novo para o celular do dono os avisos de venda de hoje, na ordem
 * em que aconteceram (para quem limpou as notificações). Chegam com o
 * horário de agora. Só para os aparelhos do dono, nunca para a equipe.
 */
export async function reenviarVendasDeHoje(): Promise<{ ok: true; enviadas: number } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false, erro: 'O Extrafix não está liberado.' }
  const db = createTarefixAdmin()
  const { data: regs } = await db.from('plano_vendas_registros').select('id, item_id, colaborador_id, criado_em').eq('empresa_id', s.empresa.id).eq('data', hojeSP()).order('criado_em').limit(60)
  if (!regs?.length) return { ok: false, erro: 'Ainda não teve venda hoje.' }
  const inscricoes = paraMarca(await inscricoesDosDonos(s.empresa.id, db), 'extrafix')
  if (!inscricoes.length) return { ok: false, erro: 'Ative as notificações neste celular primeiro.' }
  const [{ data: itens }, { data: colabs }] = await Promise.all([
    db.from('plano_vendas_itens').select('*').in('id', Array.from(new Set(regs.map((r) => r.item_id)))),
    db.from('colaboradores').select('id, nome').in('id', Array.from(new Set(regs.map((r) => r.colaborador_id)))),
  ])
  const itemPor = new Map((itens ?? []).map((i) => [i.id as string, i as ItemPlano & { titulo: string }]))
  const nomePor = new Map((colabs ?? []).map((c) => [c.id as string, c.nome as string]))
  let enviadas = 0
  for (let n = 0; n < regs.length; n++) {
    const r = regs[n]
    const item = itemPor.get(r.item_id)
    if (!item) continue
    const aviso = avisosDaVenda(nomePor.get(r.colaborador_id) ?? 'Equipe', { titulo: item.titulo, tipo: 'dia', feitas: 1, meta: 1, valor: valorDe(item), preco: precoDe(item) }).dono
    if (n > 0) await esperar(1200) // chegam uma a uma, na ordem do dia
    enviadas += (await enviar(inscricoes, { ...aviso, icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas', tag: `reenvio-${r.id}` }, db)) > 0 ? 1 : 0
  }
  return { ok: true, enviadas }
}
