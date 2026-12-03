import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { enviar, inscricoesDosDonos, paraMarca } from '@/lib/tarefix/push'
import { implantacaoSalva } from '@/lib/tarefix/extrafixLancamento'

/**
 * EXTRAFIX · gravação da implantação ficou pronta: avisa no celular quem fez o
 * pedido depois das 8h de segunda (aprovado), uma vez. Devolve quem é, para o
 * admin mandar também a mensagem no WhatsApp. Só o servidor usa este módulo.
 */
export type CompradorGravacao = { id: string; nome: string; empresa: string; whatsapp: string }

export async function compradoresDaGravacao(db = createTarefixAdmin()): Promise<CompradorGravacao[]> {
  const { data } = await db.from('vendas').select('id, nome, empresa, whatsapp, implantacao, comprado_em, criado_em').eq('produto', 'extrafix').eq('status', 'liberada')
  return (data ?? [])
    .filter((v) => implantacaoSalva(v.implantacao, new Date(v.comprado_em ?? v.criado_em)) === 'gravacao')
    .map((v) => ({ id: v.id, nome: v.nome, empresa: v.empresa, whatsapp: v.whatsapp }))
}

export async function avisarGravacaoPronta(db = createTarefixAdmin()): Promise<number> {
  const { data: cfg } = await db.from('extrafix_config').select('video_implantacao, gravacao_avisada_em').eq('id', 1).maybeSingle()
  if (!cfg?.video_implantacao || cfg.gravacao_avisada_em) return 0
  await db.from('extrafix_config').update({ gravacao_avisada_em: new Date().toISOString() }).eq('id', 1)
  const { data: vendas } = await db.from('vendas').select('email, implantacao, comprado_em, criado_em').eq('produto', 'extrafix').eq('status', 'liberada')
  let n = 0
  for (const v of vendas ?? []) {
    if (implantacaoSalva(v.implantacao, new Date(v.comprado_em ?? v.criado_em)) !== 'gravacao') continue
    const { data: dono } = await db.from('donos').select('empresa_id').eq('email', String(v.email).toLowerCase()).maybeSingle()
    if (!dono) continue
    const alvos = paraMarca(await inscricoesDosDonos(dono.empresa_id, db), 'extrafix')
    n += await enviar(alvos, { titulo: '🎥 A gravação da implantação tá pronta', corpo: 'Toque para assistir e montar o plano da sua equipe.', icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas/como-montar', tag: 'xf-gravacao' }, db)
  }
  return n
}
