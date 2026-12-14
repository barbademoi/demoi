'use server'

import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { avisarDonos, enviar, inscricoesDoColaborador } from '@/lib/tarefix/push'
import { avisoDeCorrecao, avisoDeVendaDesfeita, avisosDaVenda, desfazerVenda, registrarVenda } from '@/lib/tarefix/planoVendas'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import type { PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { planoDoVendedor, vendedorDoLink, type VendedorB2 } from '@/lib/bm2/vendasBarbeiro'
import { avisarVendaPelo2, type TextoAviso } from '@/lib/bm2/turboAvisos'

type Resposta = { ok: true; plano: PlanoTela | null } | { ok: false; erro: string; plano?: PlanoTela | null }

const LINK_DONO = '/tarefix/painel/vendas'

/** Avisa o dono (e o barbeiro) pelo 2.0; quem não ligou os avisos do 2.0 recebe pelo app de vendas. */
async function avisar(v: VendedorB2, chave: string, dono: TextoAviso | null, barbeiro: TextoAviso | null, garantir = false) {
  const r = await avisarVendaPelo2({
    empresaId: v.empresa.id, colaboradorId: v.colaboradorId,
    barbeariaId: v.base.barbearia.id, barbeiroId: v.base.eu.id, codigo: v.base.eu.codigo,
    dono, barbeiro, chave,
  })
  if (dono && !r.dono) await avisarDonos(v.empresa, 'extra', { ...dono, icone: ICONE_EXTRAFIX, url: LINK_DONO, tag: `venda-${chave}` }, garantir)
  if (barbeiro && !r.barbeiro) {
    try {
      const db = createTarefixAdmin()
      await enviar(await inscricoesDoColaborador(v.colaboradorId, db), { ...barbeiro, icone: ICONE_EXTRAFIX, url: `/b2/${encodeURIComponent(v.base.eu.codigo)}/vendas`, tag: `venda-eu-${chave}` }, db)
    } catch (e) {
      console.error('[b2 vendas] aviso ao barbeiro:', e)
    }
  }
}

/** Sininho do painel de vendas do dono (a mesma lista do app de vendas). */
async function sininho(empresaId: string, texto: string, chave: string, link = LINK_DONO) {
  await createTarefixAdmin().from('avisos').insert({ empresa_id: empresaId, tipo: 'geral', texto, link, chave })
}

async function comPlano(v: VendedorB2, r: { ok: true } | { ok: false; erro: string }): Promise<Resposta> {
  const plano = await planoDoVendedor(v)
  return r.ok ? { ok: true, plano } : { ok: false, erro: r.erro, plano }
}

/** "+1 vendi" (ou "+1 assinante") no link do 2.0. */
export async function venderB2(codigo: string, itemId: string, assinante = false): Promise<Resposta> {
  const a = await vendedorDoLink(String(codigo))
  if (!a.ok) return { ok: false, erro: a.erro }
  const v = a.v
  const r = await registrarVenda({ colaboradorId: v.colaboradorId, empresaId: v.empresa.id }, String(itemId), hojeSP(), undefined, { assinante: assinante === true })
  if (!r.ok) return comPlano(v, r)
  if (r.venda) {
    const avisos = avisosDaVenda(v.nome, r.venda)
    const chave = r.venda.registroId ?? `${v.colaboradorId}-${Date.now()}`
    const primeiro = v.nome.split(' ')[0]
    await sininho(v.empresa.id, avisos.colaborador ? `${avisos.dono.titulo} ${avisos.dono.corpo} (${primeiro})` : `${avisos.dono.titulo} ${avisos.dono.corpo}`, `venda:${chave}`)
    const dono = avisos.colaborador ? { titulo: avisos.dono.titulo, corpo: `${avisos.dono.corpo} · ${primeiro}` } : avisos.dono
    await avisar(v, chave, dono, avisos.colaborador, true)
  }
  return comPlano(v, { ok: true })
}

/** Venda esquecida: ontem ou anteontem. */
export async function venderDiaB2(codigo: string, itemId: string, data: string, assinante = false): Promise<Resposta> {
  const a = await vendedorDoLink(String(codigo))
  if (!a.ok) return { ok: false, erro: a.erro }
  const v = a.v
  const hoje = hojeSP()
  if (data !== somarDias(hoje, -1) && data !== somarDias(hoje, -2)) return comPlano(v, { ok: false, erro: 'Dá para marcar vendas de ontem e anteontem. Mais antigas, peça para o dono lançar.' })
  const r = await registrarVenda({ colaboradorId: v.colaboradorId, empresaId: v.empresa.id }, String(itemId), hoje, undefined, { assinante: assinante === true, data })
  if (!r.ok) return comPlano(v, { ok: false, erro: r.erro === 'Este serviço não está no seu plano de hoje.' ? 'Este serviço não está no seu plano.' : r.erro })
  if (r.venda) {
    const aviso = avisoDeCorrecao('esquecida', { titulo: r.venda.titulo, data, comissao: r.venda.valor ?? 0, preco: r.venda.preco, nome: v.nome, assinante: r.venda.assinante })
    const chave = r.venda.registroId ?? `${v.colaboradorId}-${Date.now()}`
    await sininho(v.empresa.id, `${aviso.titulo}: ${aviso.corpo}`, `venda:${chave}`, '/tarefix/painel/vendas/mes')
    await avisar(v, `depois-${chave}`, aviso, null)
  }
  return comPlano(v, { ok: true })
}

/** Desfaz a última venda de hoje naquele item. */
export async function desfazerB2(codigo: string, itemId: string): Promise<Resposta> {
  const a = await vendedorDoLink(String(codigo))
  if (!a.ok) return { ok: false, erro: a.erro }
  const v = a.v
  const r = await desfazerVenda(v.colaboradorId, String(itemId), hojeSP())
  if (!r.ok) return comPlano(v, r)
  if (r.desfeita) {
    const db = createTarefixAdmin()
    const aviso = avisoDeVendaDesfeita(v.nome, r.desfeita)
    const { data: original } = await db.from('avisos').select('id, texto').eq('empresa_id', v.empresa.id).eq('chave', `venda:${r.desfeita.registroId}`).maybeSingle()
    if (original && !String(original.texto).startsWith('↩️')) await db.from('avisos').update({ texto: `↩️ Desfeita · ${original.texto}` }).eq('id', original.id)
    await sininho(v.empresa.id, `${aviso.titulo}: ${aviso.corpo}`, `venda-desfeita:${r.desfeita.registroId}`)
    await avisar(v, `desfeita-${r.desfeita.registroId}`, aviso, null)
  }
  return comPlano(v, { ok: true })
}

const reais = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: n % 1 ? 2 : 0 })

/** Ponto da campanha que não é venda (cliente novo, assinatura vendida...): +1 ou desfaz o de hoje. */
export async function pontoB2(codigo: string, servicoId: string, delta: 1 | -1): Promise<Resposta> {
  const a = await vendedorDoLink(String(codigo))
  if (!a.ok) return { ok: false, erro: a.erro }
  const v = a.v
  const { somarPontoCampanha } = await import('@/lib/bm2/turboServidor')
  const antes = (await planoDoVendedor(v))?.pontos?.bonus?.feitas ?? null
  const r = await somarPontoCampanha(v.empresa.id, v.colaboradorId, String(servicoId), delta === -1 ? -1 : 1, hojeSP())
  if (!r.ok) return comPlano(v, r)
  const plano = await planoDoVendedor(v)
  const bonus = plano?.pontos?.bonus
  const s = plano?.pontos?.servicos.find((x) => x.id === String(servicoId))
  // assinatura vendida: o dono fica sabendo; bateu o bônus: os dois comemoram
  if (delta !== -1 && bonus && antes !== null && bonus.feitas > antes && s) {
    const primeiro = v.nome.split(' ')[0]
    const chave = `assin-${v.base.eu.id}-${hojeSP()}-${bonus.feitas}`
    if (antes < bonus.meta && bonus.feitas >= bonus.meta) {
      const corpo = `${bonus.feitas} assinaturas no mês: bônus de ${reais(bonus.valor)}.`
      await sininho(v.empresa.id, `🏆 ${primeiro} bateu o bônus de assinaturas. ${corpo}`, `bonus-assin:${chave}`)
      await avisar(v, chave, { titulo: `🏆 ${primeiro} bateu o bônus de assinaturas!`, corpo }, { titulo: '🏆 Bônus de assinaturas garantido!', corpo })
    } else {
      const falta = Math.max(0, bonus.meta - bonus.feitas)
      const corpo = `${bonus.feitas} no mês${falta > 0 ? ` · faltam ${falta} para o bônus de ${reais(bonus.valor)}` : ''} · +${s.pontos} pts`
      await sininho(v.empresa.id, `⭐ ${primeiro} vendeu uma assinatura (${corpo})`, `assin:${chave}`)
      await avisar(v, chave, { titulo: `⭐ ${primeiro} vendeu uma assinatura`, corpo }, null)
    }
  }
  return { ok: true, plano }
}
