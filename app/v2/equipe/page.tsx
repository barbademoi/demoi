import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { carregarPainelDono } from '@/lib/bm2/dono'
import Cabecalho from '@/components/bm2/Cabecalho'
import { carregarMesesPassados, nivelEMissoes } from '@/lib/bm2/conquistas'
import AbasEquipe, { type LinhaEquipeV2, type Aba } from './AbasEquipe'

const ABAS: Aba[] = ['meta', 'evolucao', 'ritmo', 'niveis', 'pontos']

export default async function EquipeV2({ searchParams }: { searchParams: { aba?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/equipe')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')

  const passados = await carregarMesesPassados(supabase, p.barbearia.id, p.ciclo.mes, p.ciclo.ano)
  const abaInicial = ABAS.includes(searchParams.aba as Aba) ? (searchParams.aba as Aba) : 'meta'

  // Só o que a lista mostra (não manda as curvas inteiras para o navegador).
  const linhas: LinhaEquipeV2[] = p.equipe.map((b) => {
    const nm = nivelEMissoes({
      passados: passados.get(b.id) ?? [],
      valor: b.valor,
      situacao: b.situacao,
      anterior: b.anterior,
      atendimentos: b.atendimentos,
      atendimentosMesPassado: b.historico.length >= 2 ? b.historico[b.historico.length - 2].atendimentos : null,
      sequencia: b.sequencia,
      rotuloBase: p.modo.rotuloBase,
    })
    return {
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
    nivel: nm.nivel.nivel,
    nivelMedia: nm.nivel.media,
    missoesFeitas: nm.missoes.filter((m) => m.feita).length,
    missoesTotal: nm.missoes.length,
    medalhas: nm.medalhas.filter((m) => m.ganhou).length,
    medalhasTotal: nm.medalhas.length,
    proximoNivel: nm.nivel.proximo,
  }})

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Equipe" subtitulo={`${p.equipe.length} na equipe · ${p.ciclo.label} · por ${p.modo.rotuloBase}`} />
      <AbasEquipe linhas={linhas} temCampanha={!!p.campanha} labelAnterior={p.casa.labelAnterior} abaInicial={abaInicial} />
    </main>
  )
}
