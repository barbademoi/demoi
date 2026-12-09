import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import Cabecalho from '@/components/bm2/Cabecalho'
import AbasEquipe, { type LinhaEquipeV2 } from './AbasEquipe'

export default async function EquipeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/equipe')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')

  // Só o que a lista mostra (não manda as curvas inteiras para o navegador).
  const linhas: LinhaEquipeV2[] = p.equipe.map((b) => ({
    id: b.id,
    nome: b.nome,
    foto: b.foto,
    valor: b.valor,
    anterior: b.anterior,
    atendimentos: b.atendimentos,
    atingida: b.situacao.atingida,
    proxima: b.situacao.proxima,
    falta: b.situacao.falta,
    topo: b.situacao.topo?.alvo ?? 0,
    temMeta: b.situacao.temMeta,
    porDia: b.porDia,
    razao: b.ritmo.razao,
    temRitmo: b.ritmo.esperado > 0 && b.trabalho.feitos >= 1,
    sequencia: b.sequencia,
    pontos: b.pontos,
  }))

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Equipe" subtitulo={`${p.equipe.length} na equipe · ${p.ciclo.label} · por ${p.modo.rotuloBase}`} />
      <AbasEquipe linhas={linhas} temCampanha={!!p.campanha} labelAnterior={p.casa.labelAnterior} />
    </main>
  )
}
