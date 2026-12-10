import { createAdminClient } from '@/lib/supabase/admin'
import { valoresDoMes } from '@/lib/bm2/fase3'
import { sugerirMeta } from '@/lib/bm2/fase3Regras'
import type { PainelDono } from '@/lib/bm2/dono'
import type { SugestaoMetas } from '@/components/bm2/MetaSugerida'

/** O ciclo depois de (mes, ano). */
export function proximoCiclo(mes: number, ano: number): { mes: number; ano: number } {
  return mes === 12 ? { mes: 1, ano: ano + 1 } : { mes: mes + 1, ano }
}

/**
 * Meta sugerida para um ou mais ciclos (o atual e/ou o próximo).
 *
 * A base é a mesma para os dois: os 3 ciclos fechados antes do atual e a
 * previsão do atual. Muda só o "mesmo mês do ano passado" de cada alvo.
 */
export async function montarSugestoesMetas(
  p: PainelDono,
  barbeariaId: string,
  alvos: { mes: number; ano: number }[],
): Promise<SugestaoMetas[]> {
  const anteriores: { mes: number; ano: number }[] = []
  for (let i = 1, m = p.ciclo.mes, a = p.ciclo.ano; i <= 3; i++) {
    m -= 1
    if (m === 0) { m = 12; a -= 1 }
    anteriores.push({ mes: m, ano: a })
  }
  const admin = createAdminClient()
  const [fechados, anosPassados] = await Promise.all([
    Promise.all(anteriores.reverse().map((x) => valoresDoMes(admin, barbeariaId, x.mes, x.ano).catch(() => null))),
    Promise.all(alvos.map((x) => (x.ano - 1 >= 2024 ? valoresDoMes(admin, barbeariaId, x.mes, x.ano - 1).catch(() => null) : Promise.resolve(null)))),
  ])
  // A casa só mistura número do mesmo tipo: faturamento lançado com faturamento
  // lançado, soma da equipe com soma da equipe.
  const casaDe = (v: Awaited<ReturnType<typeof valoresDoMes>> | null) => (!v ? 0 : p.casa.fonte === 'faturamento' ? v.faturamento : v.soma)
  const passoBarbeiro = p.modo.base === 'faturamento' ? 100 : 50
  return alvos.map((alvo, k) => {
    const anoPassado = anosPassados[k]
    return {
      mes: alvo.mes,
      ano: alvo.ano,
      casa: sugerirMeta({
        fechados: fechados.map(casaDe),
        previsaoAtual: p.casa.projecao?.esperado ?? null,
        mesmoMesAnoPassado: casaDe(anoPassado) || null,
        passo: 100,
      }),
      equipe: p.equipe.map((x) => ({
        id: x.id,
        nome: x.nome,
        s: sugerirMeta({
          fechados: x.historico.slice(0, -1).map((h) => h.comissao),
          previsaoAtual: x.projecao?.esperado ?? null,
          mesmoMesAnoPassado: anoPassado?.porBarbeiro[x.id] ?? null,
          passo: passoBarbeiro,
        }),
      })),
    }
  })
}
