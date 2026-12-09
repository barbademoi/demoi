'use server'

/**
 * BarberMeta 2.0 · fase 3 · ações do dono. Todas conferem o login do 2.0
 * (quemEhDonoBm2) e gravam com o cliente de serviço, sempre presas à
 * barbearia do dono.
 */
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { carregarPainelDaBarbearia } from '@/lib/bm2/dono'
import { validarTemporada } from '@/lib/bm2/temporada'
import { lerReais } from '@/lib/bm2/sonho'
import { gerarESalvarDiagnostico, lerIndicacao, empresaDoDono } from '@/lib/bm2/fase3'
import { hojeSP } from '@/lib/tarefix/datas'

export type Resultado = { ok: true; msg?: string } | { ok: false; erro: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function dono(): Promise<{ ok: true; db: Db; barbeariaId: string; userId: string } | { ok: false; erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  return { ok: true, db: createAdminClient(), barbeariaId: quem.barbearia.id, userId: quem.userId }
}

/** O barbeiro é desta barbearia? */
async function barbeiroDaCasa(db: Db, barbeariaId: string, barbeiroId: string): Promise<boolean> {
  if (!UUID.test(barbeiroId)) return false
  const { data } = await db.from('barbeiros').select('id').eq('id', barbeiroId).eq('barbearia_id', barbeariaId).maybeSingle()
  return !!data
}

// ── TEMPORADAS ─────────────────────────────────────────────────────────────

export async function criarTemporada(_: Resultado | null, fd: FormData): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  const v = validarTemporada({
    nome: fd.get('nome'), inicio: fd.get('inicio'), duracao: fd.get('duracao'), metrica: fd.get('metrica'), premio: fd.get('premio'),
  }, hojeSP())
  if (!v.ok) return { ok: false, erro: v.erro }
  const { data: outras } = await d.db.from('bm2_temporadas').select('id').eq('barbearia_id', d.barbeariaId).lte('inicio', v.t.fim).gte('fim', v.t.inicio)
  if ((outras ?? []).length > 0) return { ok: false, erro: 'Já tem uma temporada nessas datas. Escolha outro início ou apague a outra.' }
  const { error } = await d.db.from('bm2_temporadas').insert({ barbearia_id: d.barbeariaId, ...v.t })
  if (error) return { ok: false, erro: 'Não deu para criar. Tente de novo.' }
  revalidatePath('/v2/temporadas')
  revalidatePath('/v2')
  return { ok: true, msg: 'Temporada criada. A equipe já vê na tela dela.' }
}

export async function apagarTemporada(id: string): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!UUID.test(id)) return { ok: false, erro: 'Temporada inválida.' }
  await d.db.from('bm2_temporadas').delete().eq('id', id).eq('barbearia_id', d.barbeariaId)
  revalidatePath('/v2/temporadas')
  revalidatePath('/v2')
  return { ok: true }
}

/** Encerra hoje (o ranking fica como está). */
export async function encerrarTemporada(id: string): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!UUID.test(id)) return { ok: false, erro: 'Temporada inválida.' }
  const hoje = hojeSP()
  const { data: t } = await d.db.from('bm2_temporadas').select('inicio, fim').eq('id', id).eq('barbearia_id', d.barbeariaId).maybeSingle()
  if (!t) return { ok: false, erro: 'Temporada não encontrada.' }
  if (String(t.inicio) > hoje) {
    await d.db.from('bm2_temporadas').delete().eq('id', id).eq('barbearia_id', d.barbeariaId)
  } else {
    await d.db.from('bm2_temporadas').update({ fim: hoje }).eq('id', id).eq('barbearia_id', d.barbeariaId)
  }
  revalidatePath('/v2/temporadas')
  revalidatePath('/v2')
  return { ok: true }
}

// ── DIAGNÓSTICO ────────────────────────────────────────────────────────────

export async function gerarDiagnosticoAgora(): Promise<Resultado> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  const admin = createAdminClient()
  const p = await carregarPainelDaBarbearia(admin, quem.barbearia)
  const r = await gerarESalvarDiagnostico(admin, p, { usuarioId: quem.userId })
  revalidatePath('/v2')
  return { ok: true, msg: r.fonte === 'ia' ? 'Diagnóstico novo pronto.' : 'Diagnóstico pronto (pelas regras, a IA não respondeu agora).' }
}

// ── SAÚDE DO CLUBE ─────────────────────────────────────────────────────────

export async function adicionarAssinante(_: Resultado | null, fd: FormData): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  const nome = String(fd.get('nome') ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (nome.length < 2) return { ok: false, erro: 'Digite o nome do assinante.' }
  const telefone = String(fd.get('telefone') ?? '').replace(/[^\d+()\s-]/g, '').trim().slice(0, 20) || null
  const plano = String(fd.get('plano') ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || null
  const valor = lerReais(fd.get('valor')) ?? 0
  if (valor > 100_000) return { ok: false, erro: 'Valor do plano alto demais.' }
  const barbeiroId = String(fd.get('barbeiro') ?? '')
  const ultima = String(fd.get('ultima') ?? '')
  const hoje = hojeSP()
  const ultimaVisita = /^\d{4}-\d{2}-\d{2}$/.test(ultima) && ultima <= hoje ? ultima : null
  const { count } = await d.db.from('bm2_clube').select('id', { count: 'exact', head: true }).eq('barbearia_id', d.barbeariaId)
  if ((count ?? 0) >= 2000) return { ok: false, erro: 'Chegou no limite de 2.000 assinantes.' }
  const { error } = await d.db.from('bm2_clube').insert({
    barbearia_id: d.barbeariaId, nome, telefone, plano, valor,
    barbeiro_id: barbeiroId && (await barbeiroDaCasa(d.db, d.barbeariaId, barbeiroId)) ? barbeiroId : null,
    desde: hoje, ultima_visita: ultimaVisita ?? hoje,
  })
  if (error) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath('/v2/clube')
  return { ok: true, msg: `${nome} entrou no clube.` }
}

export async function acaoAssinante(id: string, acao: 'veio' | 'cancelar' | 'reativar' | 'apagar'): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!UUID.test(id)) return { ok: false, erro: 'Assinante inválido.' }
  const hoje = hojeSP()
  const q = d.db.from('bm2_clube')
  const filtro = (x: Db) => x.eq('id', id).eq('barbearia_id', d.barbeariaId)
  if (acao === 'veio') await filtro(q.update({ ultima_visita: hoje }))
  else if (acao === 'cancelar') await filtro(q.update({ status: 'cancelado', cancelado_em: hoje }))
  else if (acao === 'reativar') await filtro(q.update({ status: 'ativo', cancelado_em: null, ultima_visita: hoje }))
  else if (acao === 'apagar') await filtro(q.delete())
  revalidatePath('/v2/clube')
  return { ok: true }
}

// ── PLACAR DOS 3 APPS: QUEM É QUEM ─────────────────────────────────────────

export async function salvarVinculo(barbeiroId: string, colaboradorId: string | null): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!(await barbeiroDaCasa(d.db, d.barbeariaId, barbeiroId))) return { ok: false, erro: 'Barbeiro inválido.' }
  let colab: string | null = null
  if (colaboradorId) {
    if (!UUID.test(colaboradorId)) return { ok: false, erro: 'Colaborador inválido.' }
    const empresa = await empresaDoDono(d.db, d.barbeariaId)
    if (!empresa) return { ok: false, erro: 'Não achei seu Tarefix/Extrafix.' }
    const { data } = await createTarefixAdmin().from('colaboradores').select('id').eq('id', colaboradorId).eq('empresa_id', empresa.id).maybeSingle()
    if (!data) return { ok: false, erro: 'Esse colaborador não é da sua equipe no Tarefix.' }
    colab = colaboradorId
  }
  const { error } = await d.db.from('bm2_vinculos_apps').upsert(
    { barbeiro_id: barbeiroId, barbearia_id: d.barbeariaId, colaborador_id: colab, atualizado_em: new Date().toISOString() },
    { onConflict: 'barbeiro_id' },
  )
  if (error) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath('/v2/placar')
  revalidatePath('/v2/equipe')
  return { ok: true }
}

// ── LOJA DE PRÊMIOS ────────────────────────────────────────────────────────

export async function criarPremio(_: Resultado | null, fd: FormData): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  const nome = String(fd.get('nome') ?? '').replace(/\s+/g, ' ').trim().slice(0, 50)
  const pontos = Math.round(Number(String(fd.get('pontos') ?? '').replace(/\D/g, '')))
  if (nome.length < 2) return { ok: false, erro: 'Diga qual é o prêmio (ex.: Folga no sábado).' }
  if (!(pontos >= 1 && pontos <= 1_000_000)) return { ok: false, erro: 'Coloque quantos pontos custa.' }
  const { count } = await d.db.from('bm2_loja_premios').select('id', { count: 'exact', head: true }).eq('barbearia_id', d.barbeariaId).eq('ativo', true)
  if ((count ?? 0) >= 30) return { ok: false, erro: 'A loja já tem 30 prêmios. Tire algum antes.' }
  const { error } = await d.db.from('bm2_loja_premios').insert({ barbearia_id: d.barbeariaId, nome, pontos })
  if (error) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath('/v2/loja')
  return { ok: true, msg: 'Prêmio na loja.' }
}

export async function tirarPremio(id: string): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!UUID.test(id)) return { ok: false, erro: 'Prêmio inválido.' }
  await d.db.from('bm2_loja_premios').update({ ativo: false }).eq('id', id).eq('barbearia_id', d.barbeariaId)
  revalidatePath('/v2/loja')
  return { ok: true }
}

export async function resolverResgate(id: string, status: 'entregue' | 'recusado'): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!UUID.test(id) || (status !== 'entregue' && status !== 'recusado')) return { ok: false, erro: 'Pedido inválido.' }
  const { data } = await d.db.from('bm2_resgates')
    .update({ status, resolvido_em: new Date().toISOString() })
    .eq('id', id).eq('barbearia_id', d.barbeariaId).eq('status', 'pedido')
    .select('id').maybeSingle()
  if (!data) return { ok: false, erro: 'Esse pedido já foi resolvido.' }
  revalidatePath('/v2/loja')
  return { ok: true }
}

// ── META DOS SONHOS: APOIO DO DONO ─────────────────────────────────────────

export async function salvarApoioSonho(barbeiroId: string, texto: string): Promise<Resultado> {
  const d = await dono()
  if (!d.ok) return d
  if (!(await barbeiroDaCasa(d.db, d.barbeariaId, barbeiroId))) return { ok: false, erro: 'Barbeiro inválido.' }
  const apoio = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || null
  const { data } = await d.db.from('bm2_sonhos').update({ apoio_dono: apoio }).eq('barbeiro_id', barbeiroId).eq('barbearia_id', d.barbeariaId).eq('mostrar_dono', true).select('barbeiro_id').maybeSingle()
  if (!data) return { ok: false, erro: 'Esse sonho não está visível para você.' }
  revalidatePath(`/v2/equipe/${barbeiroId}`)
  return { ok: true, msg: apoio ? 'Recado salvo. Ele vê no sonho dele.' : 'Recado tirado.' }
}

// ── INDIQUE E GANHE ────────────────────────────────────────────────────────

export async function criarLinkIndicacao(): Promise<Resultado> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { ok: false, erro: quem.erro }
  const r = await lerIndicacao(createAdminClient(), quem.barbearia.id, quem.barbearia.nome, true)
  if (!r) return { ok: false, erro: 'Não deu para criar o link agora. Tente de novo.' }
  revalidatePath('/v2/indique')
  return { ok: true }
}
