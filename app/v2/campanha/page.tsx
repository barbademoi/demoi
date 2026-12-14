import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { turboLigado } from '@/lib/bm2/ferramentas'
import { proximoCiclo } from '@/lib/bm2/sugestaoMetas'
import { cicloAtual } from '@/lib/ciclo'
import { garantirCampanhaCicloAtual } from '@/lib/campanha'
import { estaFechado } from '@/lib/mesFechado'
import { REGRAS_FIXAS } from '@/lib/regras'
import type { ModoPontos } from '@/types/database'
import EditorCampanha, { type CampanhaInicial } from './EditorCampanha'

export const metadata = { title: 'Campanha de pontos · BarberMeta 2.0' }
export const dynamic = 'force-dynamic'

type Periodo = { mes: number; ano: number }
const antes = (p: Periodo): Periodo => (p.mes === 1 ? { mes: 12, ano: p.ano - 1 } : { mes: p.mes - 1, ano: p.ano })

/** Campanha de pontos do mês: o que vale ponto, prêmios, mínimo, bônus e regras. */
export default async function CampanhaV2({ searchParams }: { searchParams: { mes?: string; ano?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/campanha')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any

  const c = cicloAtual(Number(b.dia_fechamento) || 1)
  const atual = { mes: c.mesRef, ano: c.anoRef }
  const prox = proximoCiclo(atual.mes, atual.ano)
  const pedido = { mes: Number(searchParams.mes), ano: Number(searchParams.ano) }
  const periodo = pedido.mes === prox.mes && pedido.ano === prox.ano ? prox : atual

  // O mês corrente nasce como cópia do anterior (igual ao painel de sempre).
  await garantirCampanhaCicloAtual(db, b.id, atual.mes, atual.ano).catch(() => {})

  const lerCampanha = async (p: Periodo) => {
    const { data } = await db.from('campanha')
      .select('id, min_pontos, min_pontos_recep, bonus_assin_qtd, bonus_assin_valor, regras_personalizadas, quem_lanca, ativo, campanha_servicos(id, emoji, nome, pontos, conta_como_assinatura, eh_servico_feedback, created_at), campanha_premios(posicao, valor)')
      .eq('barbearia_id', b.id).eq('mes', p.mes).eq('ano', p.ano).maybeSingle()
    return data as null | {
      id: string; min_pontos: number | null; min_pontos_recep: number | null; bonus_assin_qtd: number | null; bonus_assin_valor: number | string | null
      regras_personalizadas: string | null; quem_lanca: string | null; ativo: boolean | null
      campanha_servicos: { id: string; emoji: string | null; nome: string; pontos: number; conta_como_assinatura: boolean | null; eh_servico_feedback: boolean | null; created_at: string | null }[] | null
      campanha_premios: { posicao: number; valor: number | string }[] | null
    }
  }

  let camp = await lerCampanha(periodo)
  let copiadaDe: Periodo | null = null
  if (!camp) {
    // Mês que vem ainda sem campanha: começa igual à do mês corrente (só salva quando o dono tocar em Salvar).
    const fonte = antes(periodo)
    camp = await lerCampanha(fonte)
    if (camp) copiadaDe = fonte
  }
  const periodoModo = copiadaDe ?? periodo

  const [{ data: modoRow }, { data: barbRow }, fechado, { data: equipe }] = await Promise.all([
    db.from('modo_mes').select('modo').eq('barbearia_id', b.id).eq('mes', periodoModo.mes).eq('ano', periodoModo.ano).maybeSingle(),
    db.from('barbearias').select('regras_gerais').eq('id', b.id).maybeSingle(),
    estaFechado(db, b.id, periodo.mes, periodo.ano),
    db.from('barbeiros').select('tipo').eq('barbearia_id', b.id).eq('ativo', true),
  ])

  // Quantos pontos já foram lançados em cada item (remover um item apaga os pontos dele).
  const lancados: Record<string, number> = {}
  if (camp && !copiadaDe) {
    const { data: regs } = await db.from('controle_diario').select('servico_id, quantidade').eq('campanha_id', camp.id)
    for (const r of (regs ?? []) as { servico_id: string; quantidade: number }[]) lancados[r.servico_id] = (lancados[r.servico_id] ?? 0) + (Number(r.quantidade) || 0)
  }

  const turbo = await turboLigado(createAdminClient(), b.id).catch(() => false)
  const temRecepcao = ((equipe ?? []) as { tipo: string | null }[]).some((x) => x.tipo === 'recepcionista')
  const regrasDb = (barbRow?.regras_gerais ?? null) as string[] | null
  const modo = (['metas', 'pontos', 'ambos'].includes(modoRow?.modo) ? modoRow.modo : 'ambos') as ModoPontos

  const servicos = (camp?.campanha_servicos ?? [])
    .slice()
    .sort((x, y) => Number(!!y.conta_como_assinatura) - Number(!!x.conta_como_assinatura) || String(x.created_at ?? '').localeCompare(String(y.created_at ?? '')))
    .map((s) => ({
      id: copiadaDe ? undefined : s.id,
      emoji: s.emoji ?? '✂️',
      nome: s.nome,
      pontos: Number(s.pontos) || 0,
      assinatura: !!s.conta_como_assinatura,
      feedback: !!s.eh_servico_feedback,
      lancados: copiadaDe ? 0 : (lancados[s.id] ?? 0),
    }))
    // o item de feedback de outro mês não é copiado: o Feedback Premiado cria o dele
    .filter((s) => !(copiadaDe && s.feedback))

  const inicial: CampanhaInicial = {
    existe: !!camp && !copiadaDe,
    copiadaDe,
    ativo: camp?.ativo ?? true,
    modo,
    minPontos: Number(camp?.min_pontos ?? 800),
    minPontosRecep: Number(camp?.min_pontos_recep ?? 400),
    bonusQtd: Number(camp?.bonus_assin_qtd ?? 10),
    bonusValor: Number(camp?.bonus_assin_valor ?? 200),
    quemLanca: camp?.quem_lanca === 'dono' ? 'dono' : 'barbeiro',
    observacoes: camp?.regras_personalizadas ?? '',
    servicos,
    premios: (camp?.campanha_premios ?? []).slice().sort((x, y) => x.posicao - y.posicao).map((p) => Number(p.valor) || 0),
    regrasGerais: regrasDb ?? [...REGRAS_FIXAS],
    regrasPadrao: regrasDb === null,
  }

  return (
    <EditorCampanha
      key={`${periodo.ano}-${periodo.mes}`}
      periodo={periodo}
      atual={atual}
      proximo={prox}
      fechado={fechado.fechado}
      turbo={turbo}
      temRecepcao={temRecepcao}
      regrasPadrao={[...REGRAS_FIXAS]}
      inicial={inicial}
    />
  )
}
