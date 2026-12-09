import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDono, lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { valoresDoMes } from '@/lib/bm2/fase3'
import { sugerirMeta } from '@/lib/bm2/fase3Regras'
import type { SugestaoMetas } from '@/components/bm2/MetaSugerida'
import TelaMetas from './TelaMetas'

export default async function MetasV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/metas')
  const [p, b] = await Promise.all([carregarPainelDono(supabase, user.id), lerBarbeariaDoUsuario(supabase, user.id)])
  if (!p || !b) redirect('/dashboard?v1=1')

  // Meta sugerida para o próximo ciclo.
  const proxMes = p.ciclo.mes === 12 ? 1 : p.ciclo.mes + 1
  const proxAno = p.ciclo.mes === 12 ? p.ciclo.ano + 1 : p.ciclo.ano
  // Os 3 ciclos fechados antes deste.
  const anteriores: { mes: number; ano: number }[] = []
  for (let i = 1, m = p.ciclo.mes, a = p.ciclo.ano; i <= 3; i++) {
    m -= 1
    if (m === 0) { m = 12; a -= 1 }
    anteriores.push({ mes: m, ano: a })
  }
  const admin = createAdminClient()
  const [fechados, anoPassado] = await Promise.all([
    Promise.all(anteriores.reverse().map((x) => valoresDoMes(admin, b.id, x.mes, x.ano).catch(() => null))),
    proxAno - 1 >= 2024 ? valoresDoMes(admin, b.id, proxMes, proxAno - 1).catch(() => null) : Promise.resolve(null),
  ])
  // A casa só mistura número do mesmo tipo: faturamento lançado com faturamento
  // lançado, soma da equipe com soma da equipe.
  const casaDe = (v: Awaited<ReturnType<typeof valoresDoMes>> | null) => (!v ? 0 : p.casa.fonte === 'faturamento' ? v.faturamento : v.soma)
  const passoBarbeiro = p.modo.base === 'faturamento' ? 100 : 50
  const sugestao: SugestaoMetas = {
    mes: proxMes,
    ano: proxAno,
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
  return <TelaMetas p={p} sugestao={sugestao} />
}
