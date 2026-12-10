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
import { gerarESalvarDiagnostico, lerIndicacao, empresaDoDono } from '@/lib/bm2/fase3'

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
