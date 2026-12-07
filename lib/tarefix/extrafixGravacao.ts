import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { enviar, inscricoesDosDonos, paraMarca } from '@/lib/tarefix/push'

/**
 * EXTRAFIX · a aula de como usar entrou no app (o admin colou o link em
 * Acessos): avisa no celular TODOS os compradores aprovados, uma vez (a live
 * de segunda não foi gravada, então a aula vale pra quem foi e pra quem não
 * foi). Devolve quem é, para o admin mandar também no WhatsApp. Só o servidor usa.
 */
export type CompradorGravacao = { id: string; nome: string; empresa: string; whatsapp: string }

export async function compradoresDaGravacao(db = createTarefixAdmin()): Promise<CompradorGravacao[]> {
  const { data } = await db.from('vendas').select('id, nome, empresa, whatsapp').eq('produto', 'extrafix').eq('status', 'liberada')
  return (data ?? []).map((v) => ({ id: v.id, nome: v.nome, empresa: v.empresa, whatsapp: v.whatsapp }))
}

export async function avisarGravacaoPronta(db = createTarefixAdmin()): Promise<number> {
  const { data: cfg } = await db.from('extrafix_config').select('video_implantacao, gravacao_avisada_em').eq('id', 1).maybeSingle()
  if (!cfg?.video_implantacao || cfg.gravacao_avisada_em) return 0
  await db.from('extrafix_config').update({ gravacao_avisada_em: new Date().toISOString() }).eq('id', 1)
  const { data: vendas } = await db.from('vendas').select('email').eq('produto', 'extrafix').eq('status', 'liberada')
  const emails = Array.from(new Set((vendas ?? []).map((v) => String(v.email ?? '').toLowerCase()).filter(Boolean)))
  const empresas = new Set<string>()
  let n = 0
  for (const email of emails) {
    const { data: dono } = await db.from('donos').select('empresa_id').eq('email', email).maybeSingle()
    if (!dono || empresas.has(dono.empresa_id)) continue
    empresas.add(dono.empresa_id)
    const alvos = paraMarca(await inscricoesDosDonos(dono.empresa_id, db), 'extrafix')
    n += await enviar(alvos, { titulo: '🎥 A aula de como usar o Extrafix chegou', corpo: 'Toque para assistir e montar o plano da sua equipe.', icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas/como-montar', tag: 'xf-gravacao' }, db)
  }
  return n
}
