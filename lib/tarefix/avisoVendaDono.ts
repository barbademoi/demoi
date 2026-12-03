import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { avisosDaVenda } from '@/lib/tarefix/planoVendas'
import { precoDe, valorDe, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'

type Db = ReturnType<typeof createTarefixAdmin>

/** Remonta o "Venda aprovada!" do dono a partir da venda (para reenviar). Tag = venda-<id>. */
export async function avisoDaVendaParaDono(r: { id: string; item_id: string; colaborador_id: string }, db: Db = createTarefixAdmin()) {
  const [{ data: item }, { data: c }] = await Promise.all([
    db.from('plano_vendas_itens').select('*').eq('id', r.item_id).maybeSingle(),
    db.from('colaboradores').select('nome').eq('id', r.colaborador_id).maybeSingle(),
  ])
  if (!item) return null
  const aviso = avisosDaVenda(c?.nome ?? 'Equipe', { titulo: item.titulo, tipo: 'dia', feitas: 1, meta: 1, valor: valorDe(item as ItemPlano), preco: precoDe(item as ItemPlano) }).dono
  return { ...aviso, som: 'caixa' as const, icone: ICONE_EXTRAFIX, url: '/tarefix/painel/vendas', tag: `venda-${r.id}` }
}
