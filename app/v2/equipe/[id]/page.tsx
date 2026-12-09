import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { carregarMesesPassados, nivelEMissoes } from '@/lib/bm2/conquistas'
import TelaBarbeiroDono from './TelaBarbeiroDono'

export default async function BarbeiroV2({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/equipe')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const b = p.equipe.find((x) => x.id === params.id)
  if (!b) notFound()
  const passados = await carregarMesesPassados(supabase, p.barbearia.id, p.ciclo.mes, p.ciclo.ano, 6, b.id)
  const conquistas = nivelEMissoes({
    passados: passados.get(b.id) ?? [],
    valor: b.valor,
    situacao: b.situacao,
    anterior: b.anterior,
    atendimentos: b.atendimentos,
    atendimentosMesPassado: b.historico.length >= 2 ? b.historico[b.historico.length - 2].atendimentos : null,
    sequencia: b.sequencia,
    rotuloBase: p.modo.rotuloBase,
  })
  return <TelaBarbeiroDono p={p} b={b} conquistas={conquistas} />
}
