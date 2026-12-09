/**
 * BARBERMETA 2.0 · o que o lançamento acabou de conquistar.
 *
 * Lê as faixas (bronze, prata, ouro) de cada barbeiro e da casa antes e depois
 * de salvar, e devolve quem subiu de faixa. É o que vira a comemoração na tela
 * e o aviso no celular do barbeiro.
 */
import { situacaoFaixa, NOMES_FAIXA, type NomeFaixa } from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface FaixasDoMes {
  barbeiros: Map<string, { valor: number; atingida: NomeFaixa | null; proxima: { nome: NomeFaixa; falta: number } | null }>
  casa: { valor: number; atingida: NomeFaixa | null }
}

export interface Conquista {
  tipo: 'barbeiro' | 'casa'
  barbeiroId: string | null
  faixa: NomeFaixa
  valor: number
  proxima: { nome: NomeFaixa; falta: number } | null
}

const ORDEM: NomeFaixa[] = ['bronze', 'prata', 'ouro']
const nivel = (f: NomeFaixa | null) => (f ? ORDEM.indexOf(f) : -1)

export async function lerFaixasDoMes(db: Db, barbeariaId: string, mes: number, ano: number): Promise<FaixasDoMes> {
  const [{ data: meta }, { data: lanc }] = await Promise.all([
    db.from('metas')
      .select('id, meta_coletiva, meta_coletiva_bronze, meta_coletiva_prata, faturamento_acumulado')
      .eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano).maybeSingle(),
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada')
      .eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano),
  ])
  const m = meta as { id: string; meta_coletiva: number; meta_coletiva_bronze: number; meta_coletiva_prata: number; faturamento_acumulado: number | null } | null
  const { data: mi } = m
    ? await db.from('metas_individuais').select('barbeiro_id, bronze_comm, prata_comm, ouro_comm').eq('meta_id', m.id)
    : { data: [] }
  const faixasPor = new Map<string, { bronze: number; prata: number; ouro: number }>()
  for (const x of (mi ?? []) as { barbeiro_id: string; bronze_comm: number; prata_comm: number; ouro_comm: number }[]) {
    faixasPor.set(x.barbeiro_id, { bronze: Number(x.bronze_comm) || 0, prata: Number(x.prata_comm) || 0, ouro: Number(x.ouro_comm) || 0 })
  }
  const barbeiros: FaixasDoMes['barbeiros'] = new Map()
  let soma = 0
  for (const l of (lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | null }[]) {
    const valor = Number(l.comissao_acumulada) || 0
    soma += valor
    const s = situacaoFaixa(valor, faixasPor.get(l.barbeiro_id) ?? null)
    barbeiros.set(l.barbeiro_id, {
      valor,
      atingida: s.atingida,
      proxima: s.proxima ? { nome: s.proxima.nome, falta: s.falta } : null,
    })
  }
  const valorCasa = (Number(m?.faturamento_acumulado) || 0) > 0 ? Number(m!.faturamento_acumulado) : soma
  const sc = situacaoFaixa(valorCasa, m ? { bronze: m.meta_coletiva_bronze, prata: m.meta_coletiva_prata, ouro: m.meta_coletiva } : null)
  return { barbeiros, casa: { valor: valorCasa, atingida: sc.atingida } }
}

/** Quem subiu de faixa entre o antes e o depois. Pura. */
export function novasConquistas(antes: FaixasDoMes, depois: FaixasDoMes): Conquista[] {
  const lista: Conquista[] = []
  depois.barbeiros.forEach((d, id) => {
    const a = antes.barbeiros.get(id)
    if (d.atingida && nivel(d.atingida) > nivel(a?.atingida ?? null)) {
      lista.push({ tipo: 'barbeiro', barbeiroId: id, faixa: d.atingida, valor: d.valor, proxima: d.proxima })
    }
  })
  if (depois.casa.atingida && nivel(depois.casa.atingida) > nivel(antes.casa.atingida)) {
    lista.push({ tipo: 'casa', barbeiroId: null, faixa: depois.casa.atingida, valor: depois.casa.valor, proxima: null })
  }
  return lista
}

export function textoConquista(c: Conquista, nome: string | null): string {
  const faixa = NOMES_FAIXA[c.faixa]
  return c.tipo === 'casa' ? `A barbearia chegou no ${faixa}!` : `${nome ?? 'Alguém'} chegou no ${faixa}!`
}
