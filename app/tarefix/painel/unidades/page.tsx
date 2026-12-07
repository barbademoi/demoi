import { exigirDono } from '@/lib/tarefix/dono'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { carregarPainelHoje } from '@/lib/tarefix/painelHoje'
import { carregarVendasDia, temPlanoVendas } from '@/lib/tarefix/vendasPainel'
import { contarEquipe } from '@/lib/tarefix/meuDia'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { APPS_UNIDADE, PRECO_UNIDADE, appDaOferta, diasParaVencer, limparApps, percentualDaEquipe, unidadeVencida } from '@/lib/tarefix/unidades'
import { precoDaOferta, precoDoAppNaOferta } from '@/lib/compra/unidade'
import type { Empresa } from '@/lib/tarefix/tipos'
import { UnidadesCliente, type ResumoUnidade } from './UnidadesCliente'

export const metadata = { title: 'Unidades' }
export const dynamic = 'force-dynamic'

/** Como está cada barbearia do dono hoje: equipe, tarefas, Extrafix e validade. */
async function resumir(e: Empresa, hoje: string): Promise<Omit<ResumoUnidade, 'principal' | 'aberta'>> {
  const vencida = unidadeVencida(e, hoje)
  const base: Omit<ResumoUnidade, 'principal' | 'aberta'> = {
    id: e.id,
    nome: e.nome,
    equipe: 0,
    tarefas: null,
    vendas: null,
    temTarefix: tarefixLiberado(e),
    temExtrafix: extrafixLiberado(e, hoje),
    apps: e.matriz_id && e.unidade_apps ? limparApps(e.unidade_apps) : null,
    vence: e.matriz_id ? (e.unidade_ate ?? null) : null,
    dias: diasParaVencer(e, hoje),
    vencida,
  }
  if (vencida) return base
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

export default async function Unidades({ searchParams }: { searchParams: { nova?: string; renovar?: string } }) {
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
  // os apps que a unidade nova pode ter são os da conta principal (não os da aberta)
  const principal = porId.get(s.principalId)
  const appsDaConta = principal ? APPS_UNIDADE.filter((a) => (a === 'tarefix' ? tarefixLiberado(principal) : extrafixLiberado(principal, hoje))) : []
  // conta com um app só: oferta do app que falta + unidade com os dois (o preço sai do servidor)
  const app = appDaOferta(appsDaConta)
  const agora = new Date()
  const oferta = app ? { app, centavos: precoDaOferta(app, agora), separado: precoDoAppNaOferta(app, agora) + PRECO_UNIDADE.combo } : null
  return (
    <UnidadesCliente
      resumos={resumos}
      abertaNome={s.empresa.nome}
      abrirNova={searchParams.nova === '1'}
      appsDaConta={appsDaConta}
      oferta={oferta}
      principalNome={principal?.nome ?? ''}
      abrirRenovar={searchParams.renovar === '1'}
      admin={admin}
    />
  )
}
