import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono, lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { montarSugestoesMetas, proximoCiclo } from '@/lib/bm2/sugestaoMetas'
import { createAdminClient } from '@/lib/supabase/admin'
import { baseDoTrasPraFrente } from '@/lib/bm2/gerenteServidor'
import TelaMetas from './TelaMetas'

export default async function MetasV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/metas')
  const [p, b] = await Promise.all([carregarPainelDono(supabase, user.id), lerBarbeariaDoUsuario(supabase, user.id)])
  if (!p || !b) redirect('/dashboard?v1=1')

  // Meta sugerida para o próximo ciclo.
  const [[sugestao], base] = await Promise.all([
    montarSugestoesMetas(p, b.id, [proximoCiclo(p.ciclo.mes, p.ciclo.ano)]),
    baseDoTrasPraFrente(createAdminClient(), p).catch(() => ({ media: null, margem: null })),
  ])

  // Ticket de hoje (só faturamento) e a parte de cada barbeiro no faturamento.
  const fatEquipe = p.equipe.reduce((s, x) => s + (Number(x.faturamento) || 0), 0)
  const atEquipe = p.equipe.reduce((s, x) => s + (Number(x.atendimentos) || 0), 0)
  const ticket = p.casa.fonte === 'faturamento' && p.casa.atendimentos > 0
    ? p.casa.valor / p.casa.atendimentos
    : fatEquipe > 0 && atEquipe > 0 ? fatEquipe / atEquipe : null
  const usarFat = fatEquipe > 0
  const somaBase = usarFat ? fatEquipe : p.equipe.reduce((s, x) => s + (Number(x.valor) || 0), 0)
  const participacao = p.equipe.map((x) => ({
    id: x.id,
    nome: x.nome,
    parte: somaBase > 0 ? (usarFat ? Number(x.faturamento) || 0 : Number(x.valor) || 0) / somaBase : 1 / Math.max(1, p.equipe.length),
  }))

  return (
    <TelaMetas
      p={p}
      sugestao={sugestao}
      tras={{ ticket: ticket ? Math.round(ticket) : null, diasTrabalho: p.calendario.trabalho.total, participacao, media: base.media, margemFinanceiro: base.margem }}
    />
  )
}
