import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { lerPassos } from '@/lib/bm2/passos'
import { cicloNDiasAtras, hojeBrasil } from '@/lib/ciclo'
import ListaPassos from './ListaPassos'
import type { MesHistorico } from './HistoricoInicial'

export const metadata = { title: 'Primeiros passos · BarberMeta 2.0' }

export default async function ComecarV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/comecar')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const r = await lerPassos(createAdminClient(), p.barbearia.id, {
    temMetaNoMes: p.casa.situacao.temMeta || p.equipe.some((b) => b.situacao.temMeta),
    lancouNoMes: !!p.casa.ultimoLancamento,
  })
  // Primeiro acesso: os 3 meses fechados antes do atual viram o histórico.
  const admin = createAdminClient()
  const { data: bRaw } = await admin.from('barbearias').select('dia_fechamento').eq('id', p.barbearia.id).maybeSingle()
  const ciclos = cicloNDiasAtras(Number(bRaw?.dia_fechamento) || 1, 3, hojeBrasil()).reverse()
  const { data: lancRaw } = await admin.from('lancamentos').select('mes, ano, comissao_acumulada')
    .eq('barbearia_id', p.barbearia.id).in('ano', Array.from(new Set(ciclos.map((c) => c.anoRef))))
  const meses: MesHistorico[] = ciclos.map((c) => ({
    mes: c.mesRef,
    ano: c.anoRef,
    rotulo: c.label,
    total: ((lancRaw ?? []) as { mes: number; ano: number; comissao_acumulada: number | null }[])
      .filter((l) => l.mes === c.mesRef && l.ano === c.anoRef)
      .reduce((s, l) => s + (Number(l.comissao_acumulada) || 0), 0),
  }))
  return <ListaPassos r={r} historico={meses} />
}
