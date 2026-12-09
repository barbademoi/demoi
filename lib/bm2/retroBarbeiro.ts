/**
 * Retrospectiva pelo link do barbeiro (/b2/<código>/retrospectiva). Sem login:
 * o código do link é o segredo, como no /b. Respeita o que o dono deixa ver
 * (posição só se o ranking não estiver em "só o próprio").
 */
import { barbeariaTemBm2 } from './acesso'
import { carregarRetroMes, cicloAnterior, type RetroMes, type LinhaRetro, type BarbeariaRetro } from './retrospectiva'
import { carregarMesesPassados, calcularNivel, calcularMedalhas, type ResumoNivel, type Medalha } from './conquistas'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export type RetroDoBarbeiro =
  | {
      tipo: 'ok'
      barbeiro: { id: string; nome: string; foto: string | null }
      barbearia: BarbeariaRetro
      retro: RetroMes
      linha: LinhaRetro | null
      mostrarPosicao: boolean
      /** O que o dono deixa o barbeiro ver dos colegas. */
      visibilidade: 'completo' | 'posicoes' | 'proprio'
      ref: { mes: number; ano: number }
      /** Nível e medalhas até o mês da retrospectiva (inclusive). */
      nivel: ResumoNivel
      medalhas: Medalha[]
    }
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
  // Os 6 meses que terminam no mês da retrospectiva (por isso o "mês seguinte" como referência).
  const seguinte = ref.mes === 12 ? { mes: 1, ano: ref.ano + 1 } : { mes: ref.mes + 1, ano: ref.ano }
  const [retro, passadosPor] = await Promise.all([
    carregarRetroMes(db, b, ref.mes, ref.ano),
    carregarMesesPassados(db, b.id, seguinte.mes, seguinte.ano, 6, eu.id),
  ])
  const linha = retro.ranking.find((l) => l.id === eu.id) ?? null
  const visibilidade: 'completo' | 'posicoes' | 'proprio' = b.modalidade === 'sozinho' ? 'proprio' : (b.visibilidade_ranking ?? 'completo')
  const mostrarPosicao = visibilidade !== 'proprio' && retro.ranking.length > 1
  const meses = passadosPor.get(eu.id) ?? []
  const atual = meses[meses.length - 1]
  const nivel = calcularNivel(meses)
  // A sequência de dias de um mês fechado não fica guardada: essa medalha não entra na retrospectiva.
  const medalhas = calcularMedalhas({
    passados: meses.slice(0, -1),
    atual: atual ? { valor: atual.valor, faixas: atual.faixas, atendimentos: linha?.atendimentos ?? 0, sequencia: null } : null,
  }).filter((m) => m.id !== 'sequencia10')
  return { tipo: 'ok', barbeiro: { id: eu.id, nome: eu.nome, foto: eu.foto_url ?? null }, barbearia: b, retro, linha, mostrarPosicao, visibilidade, ref, nivel, medalhas }
}
