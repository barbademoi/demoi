'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, type Resultado } from '@/lib/tarefix/dono'
import { CONFIG_PADRAO } from '@/lib/tarefix/planoVendas'

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/
const diasValidos = (d: unknown) => (Array.isArray(d) ? Array.from(new Set(d.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))).sort() : [])

async function colabDaEmpresa(colaboradorId: string) {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const { data: c } = await s.db.from('colaboradores').select('id, empresa_id, eh_dono').eq('id', colaboradorId).maybeSingle()
  if (!c || c.empresa_id !== s.empresa.id || c.eh_dono) return { ok: false as const, erro: 'Colaborador não encontrado.' }
  return { s, c }
}

export type DadosItem = { id?: string; titulo: string; dica: string; tipo: 'dia' | 'mes'; dias_semana: number[]; meta_mes: number | null; ativo: boolean }

export async function salvarItemPlano(colaboradorId: string, d: DadosItem): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const titulo = d.titulo.trim().slice(0, 120)
  if (titulo.length < 2) return { ok: false, erro: 'Diga qual serviço ele deve oferecer.' }
  const tipo = d.tipo === 'mes' ? 'mes' : 'dia'
  const meta = tipo === 'mes' ? Math.round(Number(d.meta_mes)) : null
  if (tipo === 'mes' && (!Number.isFinite(meta) || (meta as number) < 1 || (meta as number) > 999)) return { ok: false, erro: 'Quantas vendas no mês? (1 a 999)' }
  const linha = {
    empresa_id: r.s.empresa.id,
    colaborador_id: colaboradorId,
    titulo,
    dica: d.dica.trim().slice(0, 240) || null,
    tipo,
    dias_semana: tipo === 'dia' ? diasValidos(d.dias_semana) : [],
    meta_mes: meta,
    ativo: d.ativo !== false,
  }
  const q = r.s.db.from('plano_vendas_itens')
  const { error } = d.id ? await q.update(linha).eq('id', d.id).eq('colaborador_id', colaboradorId) : await q.insert(linha)
  if (error) return { ok: false, erro: 'Não consegui salvar.' }
  // primeiro item: cria a configuração do lembrete com o padrão
  await r.s.db.from('plano_vendas_config').upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, ...CONFIG_PADRAO }, { onConflict: 'colaborador_id', ignoreDuplicates: true })
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

export async function excluirItemPlano(colaboradorId: string, itemId: string): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  const { error } = await r.s.db.from('plano_vendas_itens').delete().eq('id', itemId).eq('colaborador_id', colaboradorId)
  if (error) return { ok: false, erro: 'Não consegui excluir.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}

export async function salvarLembretePlano(colaboradorId: string, d: { lembrete_ativo: boolean; hora_inicio: string; hora_fim: string; dias_semana: number[] }): Promise<Resultado> {
  const r = await colabDaEmpresa(colaboradorId)
  if ('ok' in r) return r
  if (!HORA.test(d.hora_inicio) || !HORA.test(d.hora_fim)) return { ok: false, erro: 'Escolha o horário de início e fim.' }
  if (d.hora_fim <= d.hora_inicio) return { ok: false, erro: 'O fim precisa ser depois do início.' }
  const { error } = await r.s.db
    .from('plano_vendas_config')
    .upsert({ colaborador_id: colaboradorId, empresa_id: r.s.empresa.id, lembrete_ativo: Boolean(d.lembrete_ativo), hora_inicio: d.hora_inicio, hora_fim: d.hora_fim, dias_semana: diasValidos(d.dias_semana) }, { onConflict: 'colaborador_id' })
  if (error) return { ok: false, erro: 'Não consegui salvar o lembrete.' }
  revalidatePath('/tarefix/painel/plano-vendas')
  return { ok: true }
}
