/**
 * BARBERMETA 2.0 · o que a fase 3 acrescenta na tela do barbeiro.
 *
 * Mesma regra da tela: o link é o segredo e só se lê o que é do próprio
 * barbeiro (o sonho dele e o mesmo mês do ano passado).
 */
import { fatorMesmoPeriodo } from '@/lib/mesmoPeriodo'
import type { TelaBarbeiro } from './barbeiro'
import { compararAnoPassado, type ComparacaoAnoPassado } from './fase3Regras'
import { lerSonho } from './fase3'
import type { Sonho, ProjecaoSonho } from './sonho'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface ExtrasBarbeiro {
  sonho: (Sonho & { projecao: ProjecaoSonho }) | null
  anoPassado: (ComparacaoAnoPassado & { mes: number; ano: number }) | null
}

export async function carregarExtrasBarbeiro(db: Db, t: TelaBarbeiro): Promise<ExtrasBarbeiro> {
  const [sonho, anoPassadoRaw] = await Promise.all([
    lerSonho(db, t.barbeiro.id),
    db.from('lancamentos').select('comissao_acumulada').eq('barbeiro_id', t.barbeiro.id).eq('mes', t.ciclo.mes).eq('ano', t.ciclo.ano - 1).maybeSingle(),
  ])

  // ── Ano passado (mesmo mês, mesmo ponto) ──
  const total = t.calendario.dias.length
  const decorridos = t.calendario.indiceHoje >= 0 ? t.calendario.indiceHoje + 1 : total
  const cheio = Number(anoPassadoRaw?.data?.comissao_acumulada) || 0
  const comp = compararAnoPassado(t.valor, cheio, fatorMesmoPeriodo({ decorridosInclusive: decorridos, totalDoCiclo: total }))

  return {
    sonho,
    anoPassado: comp ? { ...comp, mes: t.ciclo.mes, ano: t.ciclo.ano - 1 } : null,
  }
}
