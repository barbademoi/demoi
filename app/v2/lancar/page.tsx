import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cicloAtual, hojeBrasil } from '@/lib/ciclo'
import { estaFechado } from '@/lib/mesFechado'
import { valorBase, mostraFaturamento, mostraComissao } from '@/lib/modoMeta'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import Cabecalho from '@/components/bm2/Cabecalho'
import LancarCliente, { type BarbeiroLancar } from './LancarCliente'

export default async function LancarV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/lancar')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const ciclo = cicloAtual(b.dia_fechamento ?? 1, hojeBrasil())
  const mes = ciclo.mesRef
  const ano = ciclo.anoRef
  const base = valorBase(b.modo_meta, b.base_meta)

  const [{ data: barbeirosRaw }, { data: lancRaw }, { data: metaRaw }, trava] = await Promise.all([
    supabase.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', b.id).eq('ativo', true).order('nome'),
    supabase.from('lancamentos')
      .select('barbeiro_id, comissao_acumulada, valor_faturamento, valor_comissao, numero_atendimentos')
      .eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano),
    supabase.from('metas').select('id, faturamento_acumulado, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    estaFechado(supabase, b.id, mes, ano),
  ])

  type L = { barbeiro_id: string; comissao_acumulada: number | null; valor_faturamento: number | null; valor_comissao: number | null; numero_atendimentos: number | null }
  const lanc = new Map<string, L>(((lancRaw ?? []) as L[]).map((l) => [l.barbeiro_id, l]))

  // Mesma leitura do lançamento do 1.0: sem a coluna própria, o espelho vale
  // para o valor-base.
  const barbeiros: BarbeiroLancar[] = ((barbeirosRaw ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .map((x) => {
      const l = lanc.get(x.id)
      const fat = l?.valor_faturamento != null ? Number(l.valor_faturamento) : base === 'faturamento' ? Number(l?.comissao_acumulada) || 0 : 0
      const com = l?.valor_comissao != null ? Number(l.valor_comissao) : base === 'comissao' ? Number(l?.comissao_acumulada) || 0 : 0
      return {
        id: x.id,
        nome: x.nome,
        foto: x.foto_url,
        recepcao: x.tipo === 'recepcionista',
        faturamento: fat,
        comissao: com,
        atendimentos: Number(l?.numero_atendimentos) || 0,
      }
    })
    .sort((a, z) => Number(a.recepcao) - Number(z.recepcao))

  const meta = metaRaw as { id: string; faturamento_acumulado: number | null; numero_atendimentos: number | null } | null

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Lançar" subtitulo={`Total do mês até agora · ${ciclo.label}`} voltar="/v2" />
      <LancarCliente
        mes={mes}
        ano={ano}
        fechado={trava.fechado}
        temMeta={!!meta}
        exibeFat={mostraFaturamento(b.modo_meta ?? 'comissao')}
        exibeCom={mostraComissao(b.modo_meta ?? 'comissao')}
        base={base}
        barbeiros={barbeiros}
        faturamentoCasa={Number(meta?.faturamento_acumulado) || 0}
        atendimentosCasa={Number(meta?.numero_atendimentos) || 0}
      />
    </main>
  )
}
