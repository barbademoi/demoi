/**
 * Demôi Fire · fechamento diário no celular (8h, resumo de ontem).
 * Chamado pelo pg_cron (/api/cron/fechamento) e pelo botão de teste da
 * Central. O cadeado é a linha do dia em tarefix.central_fechamentos: rodar
 * duas vezes não manda dois avisos.
 */

import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { enviarPara } from '@/lib/push/enviar'
import { ICONE_FIRE, aparelhosDoAdmin, lerCustos, lerTaxas, lerVendasCentral } from './dados'
import { avisarFire } from './avisoFire'
import { lerCliques, lerLinks } from './linksDados'
import { resumirLinks } from './links'
import { meiaNoiteSP, somarDias } from './regras'
import { diaDoFechamento, montarFechamento, textoDoFechamento, type Fechamento } from './fechamento'

export type ResultadoFechamento =
  | { ok: true; enviado: boolean; dia: string; titulo: string; corpo: string; aparelhos: number; motivo?: string }
  | { ok: false; erro: string }

async function linksDoDia(dia: string, vendas: Awaited<ReturnType<typeof lerVendasCentral>>, agora: Date): Promise<Fechamento['links']> {
  try {
    const inicio = meiaNoiteSP(dia)
    const fim = meiaNoiteSP(somarDias(dia, 1))
    const [links, cliques] = await Promise.all([lerLinks(), lerCliques(inicio, fim)])
    if (!links.length) return null
    const r = resumirLinks(links, cliques.totais, cliques.porDia, vendas, { inicio, fim }, agora)
    const melhor = [...r.linhas].sort((a, b) => b.cliques - a.cliques)[0]
    return { cliques: r.total.cliques, vendas: r.total.vendas, melhor: melhor && melhor.cliques ? { nome: melhor.link.nome, cliques: melhor.cliques } : null }
  } catch (e) {
    console.error('[fechamento] links', e)
    return null
  }
}

/** forcar: manda mesmo que o de hoje já tenha saído (o botão de teste). */
export async function enviarFechamento(agora: Date = new Date(), { forcar = false } = {}): Promise<ResultadoFechamento> {
  const dia = diaDoFechamento(agora)
  try {
    const [vendas, taxas, custos] = await Promise.all([lerVendasCentral(), lerTaxas(), lerCustos()])
    const f = montarFechamento(vendas, taxas, custos, dia, agora, await linksDoDia(dia, vendas, agora))
    const { titulo, corpo } = textoDoFechamento(f)

    const db = createTarefixAdmin()
    if (!forcar) {
      const { data, error } = await db
        .from('central_fechamentos')
        .upsert({ dia, titulo, corpo, resumo: f }, { onConflict: 'dia', ignoreDuplicates: true })
        .select('dia')
      if (error) throw new Error(error.message)
      if (!data?.length) return { ok: true, enviado: false, dia, titulo, corpo, aparelhos: 0, motivo: 'O fechamento de ontem já tinha saído.' }
    }

    const msg = { titulo, corpo, url: '/admin/vendas?p=ontem', tag: `fechamento:${dia}`, icone: ICONE_FIRE }
    // no app Demôi Fire e no 2.0 do admin 2; sem nenhum dos dois, segue pelo BarberMeta
    const fire = await avisarFire(msg)
    let entregues = fire.entregues
    if (fire.inscritos === 0) {
      const alvo = await aparelhosDoAdmin()
      if (!alvo) return { ok: true, enviado: false, dia, titulo, corpo, aparelhos: 0, motivo: 'Nenhum aparelho com os avisos ligados. No BarberMeta 2.0, abra Mais e toque em Ligar os avisos.' }
      entregues = (await enviarPara(alvo.admin, alvo.inscricoes, msg, alvo.cfg)).entregues
    }
    await db.from('central_fechamentos').update({ enviado_em: new Date().toISOString(), aparelhos: entregues }).eq('dia', dia)
    return { ok: true, enviado: entregues > 0, dia, titulo, corpo, aparelhos: entregues, motivo: entregues ? undefined : 'O envio não chegou a nenhum aparelho.' }
  } catch (e) {
    console.error('[fechamento]', e)
    return { ok: false, erro: e instanceof Error ? e.message : 'Não consegui montar o fechamento.' }
  }
}
