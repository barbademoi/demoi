import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { cicloAtual, cicloDeData, hojeBrasil } from '@/lib/ciclo'
import { diaIso } from '@/lib/fotoDoDia'
import { estaFechado } from '@/lib/mesFechado'
import { valorBase, mostraFaturamento, mostraComissao } from '@/lib/modoMeta'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { temIa } from '@/lib/bm2/ia'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import Cabecalho from '@/components/bm2/Cabecalho'
import LancarCliente, { type BarbeiroLancar } from './LancarCliente'
import AgendaNoLancar from './AgendaNoLancar'

export default async function LancarV2({ searchParams }: { searchParams?: { atualizado?: string; mes?: string; ano?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/lancar')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const diaFech = b.dia_fechamento ?? 1
  const cicloHoje = cicloAtual(diaFech, hojeBrasil())
  // Mês passado (primeiro acesso: subir os relatórios dos últimos meses).
  // Vale até 12 ciclos para trás; mês futuro volta para o atual.
  const mesUrl = Math.trunc(Number(searchParams?.mes))
  const anoUrl = Math.trunc(Number(searchParams?.ano))
  const idx = (m: number, a: number) => a * 12 + m
  const atras = idx(cicloHoje.mesRef, cicloHoje.anoRef) - idx(mesUrl, anoUrl)
  const passado = mesUrl >= 1 && mesUrl <= 12 && atras >= 1 && atras <= 12
  const ciclo = passado ? cicloDeData(new Date(anoUrl, mesUrl - 1, diaFech, 12, 0, 0), diaFech) : cicloHoje
  const mes = ciclo.mesRef
  const ano = ciclo.anoRef
  const base = valorBase(b.modo_meta, b.base_meta)

  const [{ data: barbeirosRaw }, { data: lancRaw }, { data: metaRaw }, trava, ehAdmin] = await Promise.all([
    supabase.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', b.id).eq('ativo', true).order('nome'),
    supabase.from('lancamentos')
      .select('barbeiro_id, comissao_acumulada, valor_faturamento, valor_comissao, numero_atendimentos, updated_at')
      .eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano),
    supabase.from('metas').select('id, faturamento_acumulado, numero_atendimentos').eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    estaFechado(supabase, b.id, mes, ano),
    usuarioEhAdminFire(user),
  ])

  type L = { barbeiro_id: string; comissao_acumulada: number | null; valor_faturamento: number | null; valor_comissao: number | null; numero_atendimentos: number | null; updated_at: string | null }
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

  // Último lançamento de hoje (horário de Brasília), para o aviso do "do dia".
  const ultimo = ((lancRaw ?? []) as L[]).reduce<string | null>((m, l) => (l.updated_at && (!m || l.updated_at > m) ? l.updated_at : m), null)
  const diaSP = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const lancouHojeTexto = ultimo && diaSP(new Date(ultimo)) === diaSP(new Date())
    ? `hoje às ${new Date(ultimo).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}`
    : null

  const hojeIso = passado ? ciclo.fimIso : diaIso(hojeBrasil())
  const meta = metaRaw as { id: string; faturamento_acumulado: number | null; numero_atendimentos: number | null } | null

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho
        titulo={passado ? 'Lançar mês passado' : 'Lançar'}
        subtitulo={passado ? `Total do mês fechado · ${ciclo.label}` : `Total do mês até agora · ${ciclo.label}`}
        voltar={passado ? '/v2/comecar' : '/v2'}
      />
      {passado && (
        <p className="mx-4 mb-4 rounded-xl bg-b2-sup2 px-4 py-3 text-[14px] text-b2-suave">
          Suba o relatório do sistema de <b className="text-b2-texto">{ciclo.label}</b> (de {ciclo.inicioIso.split('-').reverse().join('/')} a {ciclo.fimIso.split('-').reverse().join('/')}). Esses meses viram o histórico que o gerente usa para sugerir metas e campanha.
        </p>
      )}
      {!trava.fechado && !passado && (
        <div className="mb-4">
          <AgendaNoLancar ciclo={{ inicioIso: ciclo.inicioIso, ateIso: hojeIso < ciclo.fimIso ? hojeIso : ciclo.fimIso }} />
        </div>
      )}
      <LancarCliente
        // Muda depois de salvar pelo Agenda Serviço: a lista recomeça com os números novos.
        key={searchParams?.atualizado ?? 'lancar'}
        mes={mes}
        ano={ano}
        ciclo={{ inicioIso: ciclo.inicioIso, fimIso: ciclo.fimIso, anoRef: ano, hojeIso }}
        fechado={trava.fechado}
        temMeta={!!meta}
        exibeFat={mostraFaturamento(b.modo_meta ?? 'comissao')}
        exibeCom={mostraComissao(b.modo_meta ?? 'comissao')}
        base={base}
        barbeiros={barbeiros}
        faturamentoCasa={Number(meta?.faturamento_acumulado) || 0}
        atendimentosCasa={Number(meta?.numero_atendimentos) || 0}
        lancouHojeTexto={passado ? null : lancouHojeTexto}
        iaLigada={temIa()}
        navegador={ehAdmin}
      />
    </main>
  )
}
