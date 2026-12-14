/**
 * De onde vem o faturamento, no servidor. A leitura do relatório guarda a
 * conta em `bm2_partes_pendentes`; quando o dono salva o lançamento do mês,
 * ela vai para `bm2_faturamento_partes` (uma por barbearia e mês).
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { lerDadosPartes, type DadosPartes } from './partesFaturamento'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** Validade da leitura guardada: o dono salva logo depois de ler. */
const VALIDADE_MS = 3 * 60 * 60 * 1000

/** Guarda a conta da leitura (null apaga: a leitura nova não trouxe nada). */
export async function guardarPartesPendentes(barbeariaId: string, dados: DadosPartes | null, admin: Admin = createAdminClient()): Promise<void> {
  if (!dados) {
    await admin.from('bm2_partes_pendentes').delete().eq('barbearia_id', barbeariaId)
    return
  }
  await admin.from('bm2_partes_pendentes')
    .upsert({ barbearia_id: barbeariaId, dados, criado_em: new Date().toISOString() }, { onConflict: 'barbearia_id' })
}

/**
 * Ao salvar o lançamento do mês: a conta da última leitura vira a do mês.
 * Só se a leitura for recente e as datas do relatório caírem no mês salvo.
 */
export async function confirmarPartes(
  barbeariaId: string,
  mes: number,
  ano: number,
  ciclo: { inicioIso: string; fimIso: string },
  admin: Admin = createAdminClient(),
): Promise<boolean> {
  const { data } = await admin.from('bm2_partes_pendentes').select('dados, criado_em').eq('barbearia_id', barbeariaId).maybeSingle()
  if (!data) return false
  await admin.from('bm2_partes_pendentes').delete().eq('barbearia_id', barbeariaId)
  if (Date.now() - new Date((data as { criado_em: string }).criado_em).getTime() > VALIDADE_MS) return false
  const dados = lerDadosPartes((data as { dados: unknown }).dados)
  if (!dados) return false
  if (dados.inicio && dados.inicio < ciclo.inicioIso) return false
  if (dados.fim && dados.fim > ciclo.fimIso) return false
  const { error } = await admin.from('bm2_faturamento_partes').upsert(
    { barbearia_id: barbeariaId, ano, mes, dados, atualizado_em: new Date().toISOString() },
    { onConflict: 'barbearia_id,ano,mes' },
  )
  if (error) throw new Error(error.message)
  return true
}

export interface MesPartes { mes: number; ano: number; dados: DadosPartes; atualizadoEm: string }

/**
 * O mês mais recente com a conta salva (até o mês dado) e o mês anterior a
 * ele, quando existe, para comparar.
 */
export async function lerPartesDaBarbearia(
  admin: Admin,
  barbeariaId: string,
  ate: { mes: number; ano: number },
): Promise<{ atual: MesPartes; anterior: MesPartes | null } | null> {
  const { data } = await admin.from('bm2_faturamento_partes').select('mes, ano, dados, atualizado_em')
    .eq('barbearia_id', barbeariaId)
    .order('ano', { ascending: false }).order('mes', { ascending: false }).limit(6)
  const linhas = ((data ?? []) as { mes: number; ano: number; dados: unknown; atualizado_em: string }[])
    .filter((l) => l.ano * 12 + l.mes <= ate.ano * 12 + ate.mes)
    .map((l) => ({ mes: l.mes, ano: l.ano, dados: lerDadosPartes(l.dados), atualizadoEm: l.atualizado_em }))
    .filter((l): l is MesPartes => Boolean(l.dados))
  if (!linhas.length) return null
  const atual = linhas[0]
  const anterior = linhas.find((l) => l.ano * 12 + l.mes === atual.ano * 12 + atual.mes - 1) ?? null
  return { atual, anterior }
}

/** Os meses com a conta salva (até 12, do mais novo ao mais velho). */
export async function lerMesesPartes(admin: Admin, barbeariaId: string): Promise<MesPartes[]> {
  const { data } = await admin.from('bm2_faturamento_partes').select('mes, ano, dados, atualizado_em')
    .eq('barbearia_id', barbeariaId)
    .order('ano', { ascending: false }).order('mes', { ascending: false }).limit(12)
  return ((data ?? []) as { mes: number; ano: number; dados: unknown; atualizado_em: string }[])
    .map((l) => ({ mes: l.mes, ano: l.ano, dados: lerDadosPartes(l.dados), atualizadoEm: l.atualizado_em }))
    .filter((l): l is MesPartes => Boolean(l.dados))
}
