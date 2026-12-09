/**
 * Retrospectiva pelo link do barbeiro (/b2/<código>/retrospectiva). Sem login:
 * o código do link é o segredo, como no /b. Respeita o que o dono deixa ver
 * (posição só se o ranking não estiver em "só o próprio").
 */
import { barbeariaTemBm2 } from './acesso'
import { carregarRetroMes, cicloAnterior, type RetroMes, type LinhaRetro, type BarbeariaRetro } from './retrospectiva'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type RetroDoBarbeiro =
  | { tipo: 'ok'; barbeiro: { id: string; nome: string; foto: string | null }; barbearia: BarbeariaRetro; retro: RetroMes; linha: LinhaRetro | null; mostrarPosicao: boolean; ref: { mes: number; ano: number } }
  | { tipo: 'nao_existe' }
  | { tipo: 'sem_bm2'; codigo: string }

export async function carregarRetroDoBarbeiro(db: Db, codigo: string, pedido: { mes: number; ano: number } | null): Promise<RetroDoBarbeiro> {
  const { data: eu } = await db.from('barbeiros').select('id, nome, foto_url, barbearia_id, tipo').eq('link_codigo', codigo).eq('ativo', true).maybeSingle()
  if (!eu || eu.tipo === 'recepcionista') return { tipo: 'nao_existe' }
  if (!(await barbeariaTemBm2(db, eu.barbearia_id))) return { tipo: 'sem_bm2', codigo }
  const { data: b } = await db.from('barbearias')
    .select('id, nome, logo_url, dia_fechamento, modo_meta, base_meta, visibilidade_ranking, modalidade')
    .eq('id', eu.barbearia_id).maybeSingle()
  if (!b) return { tipo: 'nao_existe' }
  const ref = pedido ?? (() => { const c = cicloAnterior(b.dia_fechamento ?? 1); return { mes: c.mesRef, ano: c.anoRef } })()
  const retro = await carregarRetroMes(db, b, ref.mes, ref.ano)
  const linha = retro.ranking.find((l) => l.id === eu.id) ?? null
  const mostrarPosicao = (b.visibilidade_ranking ?? 'completo') !== 'proprio' && b.modalidade !== 'sozinho' && retro.ranking.length > 1
  return { tipo: 'ok', barbeiro: { id: eu.id, nome: eu.nome, foto: eu.foto_url ?? null }, barbearia: b, retro, linha, mostrarPosicao, ref }
}
