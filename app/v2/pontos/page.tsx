import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { cicloAtual, cicloDeData, hojeBrasil } from '@/lib/ciclo'
import { garantirCampanhaCicloAtual } from '@/lib/campanha'
import { estaFechado } from '@/lib/mesFechado'
import { dataLocalStr } from '@/lib/utils'
import TelaPontos, { type Pessoa, type ItemCampanha } from './TelaPontos'

export const metadata = { title: 'Pontos da equipe · BarberMeta 2.0' }
export const dynamic = 'force-dynamic'

/** Ranking de pontos com prêmios, pontos de cada um por item e dia, correções e fechamento do mês. */
export default async function PontosV2({ searchParams }: { searchParams: { m?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/pontos')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any
  const dia = Number(b.dia_fechamento) || 1

  const hoje = hojeBrasil()
  const atual = cicloAtual(dia, hoje)
  // mês passado: o ciclo que contém o dia anterior ao início do atual
  const vespera = new Date(atual.inicio)
  vespera.setDate(vespera.getDate() - 1)
  const anterior = cicloDeData(vespera, dia)
  const ciclo = searchParams.m === 'anterior' ? anterior : atual
  const ehAtual = ciclo === atual
  const mes = ciclo.mesRef
  const ano = ciclo.anoRef

  if (ehAtual) await garantirCampanhaCicloAtual(db, b.id, mes, ano).catch(() => {})

  const [{ data: camp }, { data: equipeRaw }, { data: todasCamp }, fechado] = await Promise.all([
    db.from('campanha').select('id, min_pontos, min_pontos_recep, ativo, campanha_servicos(id, emoji, nome, pontos, conta_como_assinatura, created_at), campanha_premios(posicao, valor)')
      .eq('barbearia_id', b.id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    db.from('barbeiros').select('id, nome, tipo, ativo').eq('barbearia_id', b.id).order('nome'),
    db.from('campanha').select('id').eq('barbearia_id', b.id),
    estaFechado(db, b.id, mes, ano),
  ])

  // Pontos do ciclo pela DATA (igual ao painel de sempre): cobre lançamentos ligados a campanhas de outro mês.
  const ids = ((todasCamp ?? []) as { id: string }[]).map((c) => c.id)
  const [{ data: servTodos }, { data: regs }] = ids.length
    ? await Promise.all([
        db.from('campanha_servicos').select('id, nome, emoji, pontos').in('campanha_id', ids),
        db.from('controle_diario').select('barbeiro_id, servico_id, quantidade, data').in('campanha_id', ids).gte('data', ciclo.inicioIso).lte('data', ciclo.fimIso),
      ])
    : [{ data: [] }, { data: [] }]
  const servPorId = new Map(((servTodos ?? []) as { id: string; nome: string; emoji: string | null; pontos: number }[]).map((s) => [s.id, s]))

  type Reg = { barbeiro_id: string; servico_id: string; quantidade: number; data: string }
  const equipe = (equipeRaw ?? []) as { id: string; nome: string; tipo: string | null; ativo: boolean | null }[]
  const porPessoa = new Map<string, Reg[]>()
  for (const r of (regs ?? []) as Reg[]) porPessoa.set(r.barbeiro_id, [...(porPessoa.get(r.barbeiro_id) ?? []), r])

  const pessoas: Pessoa[] = equipe
    .filter((x) => x.ativo !== false || porPessoa.has(x.id))
    .map((x) => {
      const lista = porPessoa.get(x.id) ?? []
      const porItem: Record<string, number> = {}
      const dias = new Map<string, { data: string; pts: number; itens: Record<string, number> }>()
      let pts = 0
      for (const r of lista) {
        const p = (Number(servPorId.get(r.servico_id)?.pontos) || 0) * (Number(r.quantidade) || 0)
        pts += p
        porItem[r.servico_id] = (porItem[r.servico_id] ?? 0) + (Number(r.quantidade) || 0)
        const d = dias.get(r.data) ?? { data: r.data, pts: 0, itens: {} }
        d.pts += p
        d.itens[r.servico_id] = (d.itens[r.servico_id] ?? 0) + (Number(r.quantidade) || 0)
        dias.set(r.data, d)
      }
      return {
        id: x.id,
        nome: x.nome,
        recepcao: x.tipo === 'recepcionista',
        ativo: x.ativo !== false,
        pts,
        porItem,
        dias: Array.from(dias.values()).sort((a, c) => c.data.localeCompare(a.data)),
      }
    })

  const itens: ItemCampanha[] = ((camp?.campanha_servicos ?? []) as { id: string; emoji: string | null; nome: string; pontos: number; conta_como_assinatura: boolean | null; created_at: string | null }[])
    .slice()
    .sort((x, y) => Number(!!y.conta_como_assinatura) - Number(!!x.conta_como_assinatura) || String(x.created_at ?? '').localeCompare(String(y.created_at ?? '')))
    .map((s) => ({ id: s.id, emoji: s.emoji ?? '✂️', nome: s.nome, pontos: Number(s.pontos) || 0 }))
  // itens de outras campanhas que aparecem nos lançamentos (só leitura)
  const nomes: Record<string, { nome: string; emoji: string; pontos: number }> = {}
  servPorId.forEach((s, id) => { nomes[id] = { nome: s.nome, emoji: s.emoji ?? '✂️', pontos: Number(s.pontos) || 0 } })

  const hojeIso = dataLocalStr(hoje)
  return (
    <TelaPontos
      ciclo={{ mes, ano, inicio: ciclo.inicioIso, fim: ciclo.fimIso, ehAtual }}
      hoje={hojeIso}
      fechado={fechado.fechado}
      campanha={camp ? {
        ativo: camp.ativo !== false,
        minPontos: Number(camp.min_pontos) || 0,
        minRecep: Number(camp.min_pontos_recep) || 0,
        premios: ((camp.campanha_premios ?? []) as { posicao: number; valor: number | string }[]).slice().sort((x, y) => x.posicao - y.posicao).map((p) => Number(p.valor) || 0),
      } : null}
      itens={itens}
      nomes={nomes}
      pessoas={pessoas}
    />
  )
}
