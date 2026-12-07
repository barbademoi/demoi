import { exigirDono } from '@/lib/tarefix/dono'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { carregarPainelHoje } from '@/lib/tarefix/painelHoje'
import { carregarVendasDia, temPlanoVendas } from '@/lib/tarefix/vendasPainel'
import { contarEquipe } from '@/lib/tarefix/meuDia'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { percentualDaEquipe } from '@/lib/tarefix/unidades'
import type { Empresa } from '@/lib/tarefix/tipos'
import { UnidadesCliente, type ResumoUnidade } from './UnidadesCliente'

export const metadata = { title: 'Unidades' }
export const dynamic = 'force-dynamic'

/** Como está cada barbearia do dono hoje: equipe, tarefas e Extrafix. */
async function resumir(e: Empresa, hoje: string): Promise<Omit<ResumoUnidade, 'principal' | 'aberta'>> {
  const base = { id: e.id, nome: e.nome, equipe: 0, tarefas: null, vendas: null } as Omit<ResumoUnidade, 'principal' | 'aberta'>
  try {
    base.equipe = await contarEquipe(e.id)
    const [painel, vendas] = await Promise.all([
      tarefixLiberado(e) && base.equipe > 0 ? carregarPainelHoje(e).catch(() => null) : null,
      extrafixLiberado(e) && (await temPlanoVendas(e.id)) ? carregarVendasDia(e.id, hoje).catch(() => null) : null,
    ])
    if (painel) {
      const cards = painel.cards.filter((c) => !c.folga)
      const feitas = cards.reduce((s, c) => s + (c.placar?.feitas ?? 0), 0)
      const total = cards.reduce((s, c) => s + (c.placar?.total ?? 0), 0)
      base.tarefas = { percentual: percentualDaEquipe(cards.map((c) => c.placar)), feitas, total, fechado: painel.fechado }
    }
    if (vendas) base.vendas = { hoje: vendas.total.vendas, hojeR: vendas.total.cheio, mes: vendas.totalMes.vendas, mesR: vendas.totalMes.cheio }
  } catch {
    // uma unidade com problema não derruba a visão geral
  }
  return base
}

export default async function Unidades({ searchParams }: { searchParams: { nova?: string } }) {
  const s = await exigirDono()
  const ids = s.unidades.map((u) => u.id)
  const { data } = await createTarefixAdmin().from('empresas').select('*').in('id', ids)
  const porId = new Map(((data ?? []) as Empresa[]).map((e) => [e.id, e]))
  const hoje = hojeSP()
  const admin = await ehAdmin(s.userId).catch(() => false)
  const resumos: ResumoUnidade[] = await Promise.all(
    s.unidades
      .map((u) => porId.get(u.id))
      .filter((e): e is Empresa => Boolean(e))
      .map(async (e) => ({ ...(await resumir(e, hoje)), principal: e.id === s.principalId, aberta: e.id === s.empresa.id }))
  )
  return (
    <UnidadesCliente
      resumos={resumos}
      abertaNome={s.empresa.nome}
      abrirNova={searchParams.nova === '1'}
      temTarefix={tarefixLiberado(s.empresa)}
      temExtrafix={extrafixLiberado(s.empresa)}
      admin={admin}
    />
  )
}
