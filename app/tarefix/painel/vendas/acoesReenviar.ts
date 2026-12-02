'use server'

import { donoOuErro } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { hojeSP } from '@/lib/tarefix/datas'
import { extrafixLiberado, ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { enviar, estaMudo, inscricoesDosDonos } from '@/lib/tarefix/push'
import { avisosDaVenda } from '@/lib/tarefix/planoVendas'
import { precoDe, valorDe, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'

type Db = ReturnType<typeof createTarefixAdmin>
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Para onde reenviar: os aparelhos do dono que estão confirmando os avisos;
 * se nenhum confirmou ainda (ou todos estão mudos), todos os aparelhos dele.
 */
async function aparelhosParaReenvio(empresaId: string, db: Db) {
  const todas = await inscricoesDosDonos(empresaId, db)
  const boas = todas.filter((i) => i.ultimo_recebido_em && !estaMudo(i))
  return boas.length ? boas : todas
}

async function mensagemDaVenda(r: { id: string; item_id: string; colaborador_id: string }, db: Db) {
  const [{ data: item }, { data: c }] = await Promise.all([
    db.from('plano_vendas_itens').select('*').eq('id', r.item_id).maybeSingle(),
    db.from('colaboradores').select('nome').eq('id', r.colaborador_id).maybeSingle(),
  ])
  if (!item) return null
  const aviso = avisosDaVenda(c?.nome ?? 'Equipe', { titulo: item.titulo, tipo: 'dia', feitas: 1, meta: 1, valor: valorDe(item as ItemPlano), preco: precoDe(item as ItemPlano) }).dono
  // mesma tag da venda: se chegar, o painel marca "chegou"
  return { ...aviso, icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas', tag: `venda-${r.id}` }
}

/** Reenvia para o celular do dono o aviso de UMA venda (de hoje). */
export async function reenviarAvisoDeVenda(registroId: string): Promise<{ ok: true; aparelhos: number } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false, erro: 'O Extrafix não está liberado.' }
  const db = createTarefixAdmin()
  const { data: r } = await db.from('plano_vendas_registros').select('id, item_id, colaborador_id, data').eq('id', registroId).eq('empresa_id', s.empresa.id).maybeSingle()
  if (!r) return { ok: false, erro: 'Venda não encontrada.' }
  const alvos = await aparelhosParaReenvio(s.empresa.id, db)
  if (!alvos.length) return { ok: false, erro: 'Ative as notificações neste celular primeiro.' }
  const msg = await mensagemDaVenda(r, db)
  if (!msg) return { ok: false, erro: 'O serviço desta venda não existe mais.' }
  const n = await enviar(alvos, msg, db)
  return n > 0 ? { ok: true, aparelhos: n } : { ok: false, erro: 'Nenhum aparelho aceitou. Confira se as notificações estão ativadas.' }
}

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
  const alvos = await aparelhosParaReenvio(s.empresa.id, db)
  if (!alvos.length) return { ok: false, erro: 'Ative as notificações neste celular primeiro.' }
  let enviadas = 0
  for (let n = 0; n < regs.length; n++) {
    const msg = await mensagemDaVenda(regs[n], db)
    if (!msg) continue
    if (n > 0) await esperar(1200) // chegam uma a uma, na ordem do dia
    enviadas += (await enviar(alvos, msg, db)) > 0 ? 1 : 0
  }
  return { ok: true, enviadas }
}
