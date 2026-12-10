import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono, lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { montarSugestoesMetas, proximoCiclo } from '@/lib/bm2/sugestaoMetas'
import { carregarMetasV2 } from '../acoes'
import EditorMetas from './EditorMetas'

export const metadata = { title: 'Cadastrar metas · BarberMeta 2.0' }

export default async function EditarMetasV2({ searchParams }: { searchParams: { mes?: string; ano?: string; usar?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/metas/editar')
  const [p, b] = await Promise.all([carregarPainelDono(supabase, user.id), lerBarbeariaDoUsuario(supabase, user.id)])
  if (!p || !b) redirect('/dashboard?v1=1')

  const atual = { mes: p.ciclo.mes, ano: p.ciclo.ano }
  const prox = proximoCiclo(atual.mes, atual.ano)
  // Período pedido na URL (ex.: vindo da sugestão do mês que vem). Nunca antes do atual.
  const mesUrl = Number(searchParams.mes)
  const anoUrl = Number(searchParams.ano)
  const valido = mesUrl >= 1 && mesUrl <= 12 && anoUrl >= atual.ano && (anoUrl > atual.ano || mesUrl >= atual.mes) && anoUrl <= atual.ano + 1
  const periodo = valido ? { mes: mesUrl, ano: anoUrl } : atual

  const [{ data: barbeirosRaw }, inicial, sugestoes] = await Promise.all([
    supabase
      .from('barbeiros')
      .select('id, nome, foto_url, tipo')
      .eq('barbearia_id', b.id)
      .eq('ativo', true)
      .order('nome'),
    carregarMetasV2(periodo.mes, periodo.ano),
    montarSugestoesMetas(p, b.id, [atual, prox]),
  ])
  if ('error' in inicial) redirect('/v2/metas')
  // Recepcionistas ficam só na campanha de pontos, fora das metas (igual ao painel de sempre).
  const barbeiros = ((barbeirosRaw ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .filter((x) => x.tipo !== 'recepcionista')
    .map((x) => ({ id: x.id, nome: x.nome, foto: x.foto_url }))

  return (
    <EditorMetas
      atual={atual}
      periodoInicial={periodo}
      diaFechamento={Number(b.dia_fechamento) || 1}
      modoMeta={(b.modo_meta as 'faturamento' | 'comissao' | 'ambos' | null) ?? 'comissao'}
      baseMeta={(b.base_meta as 'faturamento' | 'comissao' | null) ?? 'comissao'}
      barbeiros={barbeiros}
      inicial={inicial}
      sugestoes={sugestoes}
      usarSugestao={searchParams.usar === 'sugestao'}
      casaFonte={p.casa.fonte}
    />
  )
}
