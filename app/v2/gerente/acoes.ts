'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { rodarGerente, copiarCampanha, montarPlano, gravarMensagens } from '@/lib/bm2/gerenteServidor'
import { carregarPainelDaBarbearia } from '@/lib/bm2/dono'
import { nomeDoMes } from '@/lib/bm2/formato'
import type { AcaoMensagem } from '@/lib/bm2/gerente'
import { salvarMetasV2, carregarMetasV2 } from '../metas/acoes'

/** Gera agora as mensagens de hoje (as mesmas das 9h05), sem aviso no celular. */
export async function gerarHoje(): Promise<{ ok: true; novas: number } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  try {
    const r = await rodarGerente(createAdminClient(), quem.barbearia.id, { push: false })
    revalidatePath('/v2/gerente')
    revalidatePath('/v2')
    return { ok: true, novas: r.novas }
  } catch (e) {
    console.error('[bm2] erro ao gerar as mensagens de hoje:', e)
    return { ok: false, erro: 'Não deu para gerar agora. Tente de novo em instantes.' }
  }
}

const NUM = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Botão de uma mensagem do gerente (ex.: "Aprovar o plano"). Confere que a
 * mensagem é do dono desta barbearia, executa e marca como resolvida.
 */
export async function executarAcao(mensagemId: string, acao: string): Promise<{ ok: true; resultado: string; acoes?: AcaoMensagem[] } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  const admin = createAdminClient()
  const { data: m } = await admin.from('bm2_mensagens')
    .select('id, barbearia_id, destino, tipo, dados, resolvida_em, resultado')
    .eq('id', String(mensagemId)).maybeSingle()
  if (!m || m.barbearia_id !== quem.barbearia.id || m.destino !== 'dono') return { ok: false, erro: 'Mensagem não encontrada.' }
  if (m.resolvida_em) return { ok: true, resultado: m.resultado ?? 'Já feito.' }

  try {
    if (acao === 'aprovar-plano' && m.tipo === 'plano-mes') {
      const d = (m.dados ?? {}) as {
        alvo?: { mes: number; ano: number }
        casa?: { bronze: number; prata: number; ouro: number } | null
        equipe?: { id: string; bronze: number; prata: number; ouro: number }[]
        campanhaOrigem?: string | null
      }
      if (!d.alvo) return { ok: false, erro: 'Plano sem mês.' }
      const alvo = { mes: Number(d.alvo.mes), ano: Number(d.alvo.ano) }

      // Prêmios: os do próprio mês (se já existe a linha) ou os do mês anterior.
      const ref = await carregarMetasV2(alvo.mes, alvo.ano)
      if ('error' in ref) return { ok: false, erro: ref.error }
      const fonte = ref.existe ? { casa: ref.casa, barbeiros: ref.barbeiros } : ref.anterior
      const premiosDe = new Map((fonte?.barbeiros ?? []).map((b) => [b.id, b]))
      // Barbeiros que já tinham meta no mês (sem sugestão) continuam como estão.
      const existentes = ref.existe ? ref.barbeiros : []
      const sugeridos = new Map((d.equipe ?? []).map((b) => [b.id, b]))

      const { data: metaModo } = await admin.from('metas').select('modo_meta, base_meta')
        .eq('barbearia_id', quem.barbearia.id).order('ano', { ascending: false }).order('mes', { ascending: false }).limit(1).maybeSingle()
      const modoMeta = (['faturamento', 'comissao', 'ambos'].includes(metaModo?.modo_meta) ? metaModo!.modo_meta : 'comissao') as 'faturamento' | 'comissao' | 'ambos'
      const baseMeta = (metaModo?.base_meta === 'faturamento' ? 'faturamento' : 'comissao') as 'faturamento' | 'comissao'

      const ids = new Set<string>([...Array.from(sugeridos.keys()), ...existentes.map((b) => b.id)])
      const barbeiros = Array.from(ids).map((id) => {
        const s = sugeridos.get(id)
        const ex = existentes.find((b) => b.id === id)
        const pr = premiosDe.get(id)
        return {
          id,
          bronze: s ? NUM(s.bronze) : ex?.bronze ?? 0,
          prata: s ? NUM(s.prata) : ex?.prata ?? 0,
          ouro: s ? NUM(s.ouro) : ex?.ouro ?? 0,
          premioBronze: pr?.premioBronze ?? '',
          premioPrata: pr?.premioPrata ?? '',
          premioOuro: pr?.premioOuro ?? '',
        }
      })
      const casaP = fonte?.casa
      const res = await salvarMetasV2({
        mes: alvo.mes,
        ano: alvo.ano,
        modoMeta,
        baseMeta,
        casa: {
          bronze: NUM(d.casa?.bronze), prata: NUM(d.casa?.prata), ouro: NUM(d.casa?.ouro),
          premioBronze: casaP?.premioBronze ?? '', premioPrata: casaP?.premioPrata ?? '', premioOuro: casaP?.premioOuro ?? '',
        },
        barbeiros,
      })
      if ('error' in res) return { ok: false, erro: res.error }

      let copiou = false
      if (d.campanhaOrigem) copiou = await copiarCampanha(admin, quem.barbearia.id, d.campanhaOrigem, alvo)

      const mesNome = nomeDoMes(alvo.mes)
      const resultado = `Plano aprovado: metas de ${mesNome} salvas${copiou ? ' e campanha de pontos copiada' : ''}.`
      const acoes = [{ rotulo: 'Ver as metas', href: `/v2/metas/editar?mes=${alvo.mes}&ano=${alvo.ano}` }]
      await admin.from('bm2_mensagens').update({ resolvida_em: new Date().toISOString(), resultado, acoes }).eq('id', m.id)
      revalidatePath('/v2', 'layout')
      revalidatePath('/b2/[codigo]', 'layout')
      return { ok: true, resultado, acoes }
    }
    return { ok: false, erro: 'Esta ação não existe.' }
  } catch (e) {
    console.error('[bm2] ação do gerente:', acao, e)
    return { ok: false, erro: 'Não deu agora. Tente de novo em instantes.' }
  }
}

/**
 * Primeiro acesso: monta agora o plano (metas sugeridas + campanha) com o
 * histórico que já foi lançado e põe na conversa do gerente.
 */
export async function montarPlanoAgora(): Promise<{ ok: true } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  try {
    const admin = createAdminClient()
    const p = await carregarPainelDaBarbearia(admin, quem.barbearia)
    const plano = await montarPlano(admin, p, { forcar: true })
    if (!plano) return { ok: false, erro: 'Ainda não há histórico para sugerir as metas. Lance pelo menos um mês passado.' }
    await gravarMensagens(admin, quem.barbearia.id, [plano])
    revalidatePath('/v2/gerente')
    return { ok: true }
  } catch (e) {
    console.error('[bm2] montar plano agora:', e)
    return { ok: false, erro: 'Não deu agora. Tente de novo em instantes.' }
  }
}
