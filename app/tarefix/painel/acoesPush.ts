'use server'

import { ICONE_EXTRAFIX, tarefixLiberado } from '@/lib/tarefix/extrafix'

import { revalidatePath } from 'next/cache'
import { donoOuErro, falha, type Resultado } from '@/lib/tarefix/dono'
import { chavesVapid, enviarDetalhado, inscricoesDosDonos, PUSH_PADRAO, type TipoPush } from '@/lib/tarefix/push'
import { apagarInscricao, gravarInscricao, type InscricaoNavegador } from '@/lib/tarefix/pushInscricao'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'

export async function chavePushDono(): Promise<{ ok: true; chave: string } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const { publica } = await chavesVapid()
  return { ok: true, chave: publica }
}

/** app: 'extrafix' quando o dono ativa dentro do app Extrafix da tela inicial (recebe os avisos de venda). */
export async function ativarPushDono(inscricao: InscricaoNavegador, navegador: string, app?: string | null): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  // fica na principal: o mesmo aparelho recebe os avisos de todas as unidades do dono
  return gravarInscricao({ empresa_id: s.principalId, dono_id: s.dono.id }, inscricao, navegador, app === 'extrafix' ? 'extrafix' : null)
}

export async function desativarPushDono(endpoint: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  await apagarInscricao(endpoint, { dono_id: s.dono.id })
  return { ok: true }
}

/** Liga/desliga cada tipo de aviso da empresa. */
export async function salvarTiposPush(tipos: Partial<Record<TipoPush, boolean>>): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const limpo = Object.fromEntries(Object.keys(PUSH_PADRAO).map((k) => [k, Boolean(tipos?.[k as TipoPush])]))
  const { error } = await s.db.from('empresas').update({ push_tipos: limpo }).eq('id', s.empresa.id)
  if (error) return falha(error)
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
  return { ok: true }
}

/**
 * Depois de ligar de novo pela faixa do topo do painel: um aviso de teste só
 * para este celular (a tag nova faz o app confirmar que mostrou, e a faixa some).
 */
export async function testarEsteAparelho(endpoint: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const { data: ins } = await createTarefixAdmin()
    .from('push_inscricoes')
    .select('id, endpoint, p256dh, auth, app')
    .eq('endpoint', String(endpoint ?? ''))
    .eq('dono_id', s.dono.id)
    .maybeSingle()
  if (!ins) return { ok: false, erro: 'Não achei este celular. Toque no botão de novo.' }
  const xf = ins.app === 'extrafix'
  const r = await enviarDetalhado([ins], { titulo: xf ? 'Extrafix ✅' : 'Tarefix ✅', corpo: 'Avisos ligados neste celular.', url: '/tarefix/painel', tag: `teste-${Date.now()}`, ...(xf ? { icone: ICONE_EXTRAFIX } : {}) })
  if (!r.ok) return { ok: false, erro: 'O celular não aceitou o aviso de teste. Feche o app, abra pelo ícone da tela de início e tente de novo.' }
  revalidatePath('/tarefix/painel', 'layout')
  return { ok: true }
}

/** Manda uma notificação de teste para os aparelhos do dono (e diz o que aconteceu em cada um). */
export async function testarPushDono(): Promise<{ ok: true; enviados: number; total: number } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const inscricoes = await inscricoesDosDonos(s.empresa.id)
  if (!inscricoes.length) return { ok: false, erro: 'Nenhum celular está ativado para receber os seus avisos. Toque em "Ativar notificações" acima, neste celular.' }
  const xf = !tarefixLiberado(s.empresa)
  const r = await enviarDetalhado(inscricoes, { titulo: xf ? 'Extrafix ✅' : 'Tarefix ✅', corpo: 'Notificações funcionando neste aparelho.', url: '/tarefix/painel', tag: 'teste', ...(xf ? { icone: ICONE_EXTRAFIX } : {}) })
  if (!r.ok) {
    const motivo = r.falhas.map((f) => `${f.servico}: ${f.status === 404 || f.status === 410 ? 'inscrição vencida (removida)' : `erro ${f.status ?? '?'}`}`).join(' · ')
    return { ok: false, erro: `Nenhum aparelho recebeu (${motivo}). Toque em "Desativar" e depois "Ativar" de novo neste celular.` }
  }
  return { ok: true, enviados: r.ok, total: inscricoes.length }
}
