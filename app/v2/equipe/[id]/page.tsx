import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { carregarMesesPassados, nivelEMissoes } from '@/lib/bm2/conquistas'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerSonho, lerElogios } from '@/lib/bm2/fase3'
import TelaBarbeiroDono from './TelaBarbeiroDono'

export default async function BarbeiroV2({ params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/equipe')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const b = p.equipe.find((x) => x.id === params.id)
  if (!b) notFound()
  const admin = createAdminClient()
  const desde = new Date(Date.now() - 60 * 86400000).toISOString()
  const [passados, sonho, elogios] = await Promise.all([
    carregarMesesPassados(supabase, p.barbearia.id, p.ciclo.mes, p.ciclo.ano, 6, b.id),
    lerSonho(admin, b.id).catch(() => null),
    lerElogios(admin, p.barbearia.id, desde, { para: b.id }).catch(() => []),
  ])
  const nomes = new Map(p.equipe.map((x) => [x.id, x.nome.split(' ')[0]]))
  const recebidos = elogios.slice(0, 8).map((e) => ({ ...e, deNome: nomes.get(e.de) ?? 'Colega' }))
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
  return <TelaBarbeiroDono p={p} b={b} conquistas={conquistas} sonho={sonho && sonho.mostrarDono ? sonho : null} elogios={recebidos} totalElogios={elogios.length} />
}
