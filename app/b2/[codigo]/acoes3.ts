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

export type Resultado = { ok: true; msg?: string } | { ok: false; erro: string }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const CODIGO = /^[A-Za-z0-9_-]{3,64}$/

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
