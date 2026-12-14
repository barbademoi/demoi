'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { anoMesDe, hojeSP, mesAnterior } from '@/lib/tarefix/datas'
import { extrafixLiberado, ICONE_EXTRAFIX, motivoBloqueio } from '@/lib/tarefix/extrafix'
import { enviar, inscricoesDoColaborador } from '@/lib/tarefix/push'
import { avisoDeCorrecao, excluirRegistro, registrarVenda } from '@/lib/tarefix/planoVendas'
import { avisarVendaPelo2 } from '@/lib/bm2/turboAvisos'

/**
 * Vendas › correções do dono: tirar uma venda marcada por engano ou lançar
 * uma que o barbeiro esqueceu. O barbeiro é avisado no celular e a venda
 * aparece no extrato dele como "pelo dono".
 */

type Db = ReturnType<typeof createTarefixAdmin>
const DATA = /^\d{4}-\d{2}-\d{2}$/

async function avisarBarbeiro(colaboradorId: string, msg: { titulo: string; corpo: string }, db: Db) {
  try {
    const { data: c } = await db.from('colaboradores').select('token_acesso, empresa_id').eq('id', colaboradorId).maybeSingle()
    // BarberMeta 2.0 com o Turbo: o aviso vai pelo 2.0; quem não ligou lá recebe no app de vendas
    if (c?.empresa_id) {
      const pelo2 = await avisarVendaPelo2({ empresaId: c.empresa_id, colaboradorId, chave: `correcao-${colaboradorId}-${Date.now()}`, barbeiro: msg })
      if (pelo2.barbeiro) return
    }
    await enviar(await inscricoesDoColaborador(colaboradorId, db), { ...msg, icone: ICONE_EXTRAFIX, url: c?.token_acesso ? `/tarefix/c/${c.token_acesso}` : '/tarefix', tag: `correcao-${Date.now()}` }, db)
  } catch (e) {
    console.error('[tarefix] aviso de correção para o colaborador', e)
  }
}

function atualizarTelas() {
  revalidatePath('/tarefix/painel/vendas')
  revalidatePath('/tarefix/painel/vendas/mes')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
}

/** Dono tira uma venda (marcada por engano). */
export async function excluirVendaDono(registroId: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false, erro: motivoBloqueio(s.empresa) }
  const db = createTarefixAdmin()
  const r = await excluirRegistro(String(registroId), s.empresa.id, db)
  if (!r.ok) return r
  // o "Venda aprovada!" do sininho fica marcado como tirado
  const { data: original } = await db.from('avisos').select('id, texto').eq('empresa_id', s.empresa.id).eq('chave', `venda:${registroId}`).maybeSingle()
  if (original && !String(original.texto).startsWith('✏️')) await db.from('avisos').update({ texto: `✏️ Tirada pelo dono · ${original.texto}` }).eq('id', original.id)
  await avisarBarbeiro(r.removida.colaboradorId, avisoDeCorrecao('tirou', r.removida), db)
  atualizarTelas()
  return { ok: true }
}

/** Dono lança uma venda para o barbeiro (mês atual ou o anterior, até hoje). */
export async function lancarVendaDono(colaboradorId: string, itemId: string, data: string, assinante: boolean): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  if (!extrafixLiberado(s.empresa)) return { ok: false, erro: motivoBloqueio(s.empresa) }
  const hoje = hojeSP()
  if (!DATA.test(String(data)) || data > hoje) return { ok: false, erro: 'Escolha um dia até hoje.' }
  if (anoMesDe(data) !== anoMesDe(hoje) && anoMesDe(data) !== mesAnterior(anoMesDe(hoje))) return { ok: false, erro: 'Dá para lançar vendas deste mês e do mês passado.' }
  const db = createTarefixAdmin()
  const { data: c } = await db.from('colaboradores').select('id, empresa_id, eh_dono').eq('id', colaboradorId).maybeSingle()
  if (!c || c.empresa_id !== s.empresa.id || c.eh_dono) return { ok: false, erro: 'Colaborador não encontrado.' }
  const r = await registrarVenda({ colaboradorId, empresaId: s.empresa.id }, String(itemId), hoje, db, { assinante: assinante === true, data, peloDono: true })
  if (!r.ok) return { ok: false, erro: r.erro === 'Este serviço não está no seu plano de hoje.' ? 'Esse serviço não está no plano dele.' : r.erro }
  if (r.venda) await avisarBarbeiro(colaboradorId, avisoDeCorrecao('lancou', { titulo: r.venda.titulo, data, comissao: r.venda.valor ?? 0, assinante: r.venda.assinante }), db)
  atualizarTelas()
  return { ok: true }
}
