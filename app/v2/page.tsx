import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarPainelDono } from '@/lib/bm2/dono'
import {
  lerDiagnostico, carregarAnoPassado, fatorDoPainel, lerTemporadas, temporadaAtual, rankingDaTemporada,
} from '@/lib/bm2/fase3'
import { segundaDaSemana } from '@/lib/bm2/fase3Regras'
import { lerPassos } from '@/lib/bm2/passos'
import TelaHoje, { type ExtrasHoje } from './TelaHoje'

export default async function HojeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')

  // As tabelas da fase 3 só o servidor lê (o layout já conferiu o login do 2.0).
  const admin = createAdminClient()
  const hojeIso = p.calendario.hojeIso
  const [diagnostico, anoPassado, temporadas, passos] = await Promise.all([
    lerDiagnostico(admin, p.barbearia.id, segundaDaSemana(hojeIso)).catch(() => null),
    carregarAnoPassado(admin, p.barbearia.id, p.ciclo.mes, p.ciclo.ano, {
      casa: p.casa.valor,
      fonte: p.casa.fonte,
      porBarbeiro: Object.fromEntries(p.equipe.map((b) => [b.id, b.valor])),
    }, fatorDoPainel(p)).catch(() => null),
    lerTemporadas(admin, p.barbearia.id, 4).catch(() => []),
    lerPassos(admin, p.barbearia.id, {
      temMetaNoMes: p.casa.situacao.temMeta || p.equipe.some((b) => b.situacao.temMeta),
      lancouNoMes: !!p.casa.ultimoLancamento,
    }),
  ])
  const atual = temporadaAtual(temporadas, hojeIso)
  const temporada = atual
    ? await rankingDaTemporada(admin, p.barbearia.id, atual, p.equipe.map((b) => ({ id: b.id, nome: b.nome, foto: b.foto })), hojeIso).catch(() => null)
    : null
  const x: ExtrasHoje = { diagnostico, anoPassado, temporada, passos }
  return <TelaHoje p={p} x={x} />
}
