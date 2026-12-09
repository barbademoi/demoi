'use server'

/**
 * BarberMeta 2.0 · fase 3 · ações do barbeiro (pelo link dele).
 * O link é a chave: cada ação confere o código, a barbearia com o 2.0 ligado
 * e só mexe nas linhas desse barbeiro.
 */
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarBaseBarbeiro, type BaseBarbeiro } from '@/lib/bm2/ferramentas'
import { validarSonho, lerReais, LIMITE_SONHO } from '@/lib/bm2/sonho'
import { segundaDaSemana, MOTIVOS_ELOGIO, ELOGIOS_POR_SEMANA } from '@/lib/bm2/fase3Regras'
import { saldoDoBarbeiro } from '@/lib/bm2/fase3'

export type Resultado = { ok: true; msg?: string } | { ok: false; erro: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const CODIGO = /^[A-Za-z0-9_-]{3,64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function peloLink(codigo: string): Promise<{ ok: true; db: Db; base: BaseBarbeiro } | { ok: false; erro: string }> {
  if (!CODIGO.test(codigo)) return { ok: false, erro: 'Link inválido.' }
  const db = createAdminClient()
  const r = await carregarBaseBarbeiro(db, codigo)
  if (r.tipo !== 'ok') return { ok: false, erro: 'Link inválido.' }
  return { ok: true, db, base: r.base }
}

// ── META DOS SONHOS ────────────────────────────────────────────────────────

export async function salvarSonho(codigo: string, _: Resultado | null, fd: FormData): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  const v = validarSonho({ titulo: fd.get('titulo'), valorAlvo: fd.get('valor'), guardarPorMes: fd.get('por_mes'), guardado: fd.get('guardado') })
  if (!v.ok) return { ok: false, erro: v.erro }
  const { error } = await l.db.from('bm2_sonhos').upsert({
    barbeiro_id: l.base.eu.id,
    barbearia_id: l.base.barbearia.id,
    titulo: v.sonho.titulo,
    valor_alvo: v.sonho.valorAlvo,
    guardar_por_mes: v.sonho.guardarPorMes,
    guardado: v.sonho.guardado,
    mostrar_dono: fd.get('mostrar_dono') === 'on',
    atualizado_em: new Date().toISOString(),
  }, { onConflict: 'barbeiro_id' })
  if (error) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath(`/b2/${codigo}`)
  revalidatePath(`/b2/${codigo}/sonho`)
  return { ok: true, msg: 'Sonho salvo.' }
}

/** Soma (ou tira, com valor negativo) do que já foi guardado. */
export async function guardarNoSonho(codigo: string, valorTexto: string, tirar = false): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  const valor = lerReais(valorTexto)
  if (!valor || valor <= 0) return { ok: false, erro: 'Digite um valor.' }
  const { data: s } = await l.db.from('bm2_sonhos').select('guardado').eq('barbeiro_id', l.base.eu.id).maybeSingle()
  if (!s) return { ok: false, erro: 'Crie o sonho primeiro.' }
  const novo = Math.max(0, Math.min(LIMITE_SONHO, (Number(s.guardado) || 0) + (tirar ? -valor : valor)))
  await l.db.from('bm2_sonhos').update({ guardado: novo, atualizado_em: new Date().toISOString() }).eq('barbeiro_id', l.base.eu.id)
  revalidatePath(`/b2/${codigo}`)
  revalidatePath(`/b2/${codigo}/sonho`)
  return { ok: true }
}

export async function apagarSonho(codigo: string): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  await l.db.from('bm2_sonhos').delete().eq('barbeiro_id', l.base.eu.id)
  revalidatePath(`/b2/${codigo}`)
  revalidatePath(`/b2/${codigo}/sonho`)
  return { ok: true }
}

// ── ELOGIO A UM COLEGA ─────────────────────────────────────────────────────

export async function enviarElogio(codigo: string, paraId: string, motivo: string, texto: string): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  if (!UUID.test(paraId) || paraId === l.base.eu.id) return { ok: false, erro: 'Escolha um colega.' }
  if (!(MOTIVOS_ELOGIO as readonly string[]).includes(motivo)) return { ok: false, erro: 'Escolha o motivo.' }
  const { data: colega } = await l.db.from('barbeiros').select('id').eq('id', paraId).eq('barbearia_id', l.base.barbearia.id).eq('ativo', true).maybeSingle()
  if (!colega) return { ok: false, erro: 'Esse colega não está na equipe.' }
  const semana = segundaDaSemana(l.base.hojeIso)
  const { count } = await l.db.from('bm2_elogios').select('id', { count: 'exact', head: true })
    .eq('de_barbeiro_id', l.base.eu.id).gte('criado_em', `${semana}T03:00:00.000Z`)
  if ((count ?? 0) >= ELOGIOS_POR_SEMANA) return { ok: false, erro: `Você já mandou ${ELOGIOS_POR_SEMANA} elogios esta semana. Na segunda libera de novo.` }
  const limpo = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) || null
  const { error } = await l.db.from('bm2_elogios').insert({
    barbearia_id: l.base.barbearia.id, de_barbeiro_id: l.base.eu.id, para_barbeiro_id: paraId, motivo, texto: limpo,
  })
  if (error) return { ok: false, erro: 'Não deu para mandar. Tente de novo.' }
  revalidatePath(`/b2/${codigo}`)
  return { ok: true, msg: 'Elogio enviado. Ele vê na tela dele.' }
}

// ── TERMÔMETRO DA SEMANA ───────────────────────────────────────────────────

export async function responderTermometro(codigo: string, nota: number): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  const n = Math.round(Number(nota))
  if (!(n >= 1 && n <= 5)) return { ok: false, erro: 'Escolha uma carinha.' }
  const semana = segundaDaSemana(l.base.hojeIso)
  const { error } = await l.db.from('bm2_termometro').upsert(
    { barbeiro_id: l.base.eu.id, barbearia_id: l.base.barbearia.id, semana, nota: n },
    { onConflict: 'barbeiro_id,semana' },
  )
  if (error) return { ok: false, erro: 'Não deu para salvar. Tente de novo.' }
  revalidatePath(`/b2/${codigo}`)
  return { ok: true, msg: 'Valeu! O dono só vê a média da equipe.' }
}

// ── LOJA DE PRÊMIOS ────────────────────────────────────────────────────────

export async function pedirResgate(codigo: string, premioId: string): Promise<Resultado> {
  const l = await peloLink(codigo)
  if (!l.ok) return l
  if (!UUID.test(premioId)) return { ok: false, erro: 'Prêmio inválido.' }
  const { data: premio } = await l.db.from('bm2_loja_premios').select('id, nome, pontos').eq('id', premioId).eq('barbearia_id', l.base.barbearia.id).eq('ativo', true).maybeSingle()
  if (!premio) return { ok: false, erro: 'Esse prêmio saiu da loja.' }
  const s = await saldoDoBarbeiro(l.db, l.base.barbearia.id, l.base.eu.id, l.base.barbearia.diaFechamento)
  const custo = Number(premio.pontos) || 0
  if (s.saldo < custo) return { ok: false, erro: `Faltam ${custo - s.saldo} pontos para esse prêmio.` }
  const { error } = await l.db.from('bm2_resgates').insert({
    barbearia_id: l.base.barbearia.id, barbeiro_id: l.base.eu.id, premio_id: premio.id, nome_premio: premio.nome,
    pontos: custo, mes: s.mes, ano: s.ano,
  })
  if (error) return { ok: false, erro: 'Não deu para pedir. Tente de novo.' }
  revalidatePath(`/b2/${codigo}/loja`)
  revalidatePath(`/b2/${codigo}`)
  return { ok: true, msg: 'Pedido feito. O dono confirma quando entregar.' }
}
