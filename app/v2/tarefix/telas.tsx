/* eslint-disable @typescript-eslint/no-explicit-any */
import Hoje from '@/app/tarefix/painel/page'
import MeuDia from '@/app/tarefix/painel/meu-dia/page'
import Mes from '@/app/tarefix/painel/mes/page'
import Historico from '@/app/tarefix/painel/historico/page'
import Avisos from '@/app/tarefix/painel/avisos/page'
import Colaboradores from '@/app/tarefix/painel/colaboradores/page'
import Colaborador from '@/app/tarefix/painel/colaboradores/[id]/page'
import Tarefas from '@/app/tarefix/painel/tarefas/page'
import Funcoes from '@/app/tarefix/painel/funcoes/page'
import Configuracoes from '@/app/tarefix/painel/configuracoes/page'
import Mentoria from '@/app/tarefix/painel/mentoria/page'
import Mentorado from '@/app/tarefix/painel/mentoria/[id]/page'
import Missoes from '@/app/tarefix/painel/mentoria/missoes/page'
import Unidades from '@/app/tarefix/painel/unidades/page'
import ComoUsar from '@/app/tarefix/painel/como-usar/page'
import Mais from '@/app/tarefix/painel/mais/page'
import Depoimento from '@/app/tarefix/painel/depoimento/page'
import Renovar from '@/app/tarefix/painel/renovar/page'
import VendasHoje from '@/app/tarefix/painel/vendas/page'
import VendasMes from '@/app/tarefix/painel/vendas/mes/page'
import Catalogo from '@/app/tarefix/painel/vendas/catalogo/page'
import ComoUsarExtrafix from '@/app/tarefix/painel/vendas/como-usar/page'
import ComoMontar from '@/app/tarefix/painel/vendas/como-montar/page'
import Planos from '@/app/tarefix/painel/plano-vendas/page'

/**
 * As telas do painel do Tarefix que abrem dentro do 2.0, pelo caminho depois
 * de /tarefix/painel ('' é o Hoje). As mesmas telas do painel de sempre.
 */
type Tela = { Pagina: (props: any) => Promise<React.JSX.Element> | React.JSX.Element; titulo: string; extrafix?: boolean; soTarefix?: boolean }

const FIXAS: Record<string, Tela> = {
  '': { Pagina: Hoje, titulo: 'Hoje', soTarefix: true },
  'meu-dia': { Pagina: MeuDia, titulo: 'Meu dia', soTarefix: true },
  mes: { Pagina: Mes, titulo: 'Mês', soTarefix: true },
  historico: { Pagina: Historico, titulo: 'Histórico', soTarefix: true },
  avisos: { Pagina: Avisos, titulo: 'Avisos' },
  colaboradores: { Pagina: Colaboradores, titulo: 'Equipe' },
  tarefas: { Pagina: Tarefas, titulo: 'Tarefas', soTarefix: true },
  funcoes: { Pagina: Funcoes, titulo: 'Funções', soTarefix: true },
  configuracoes: { Pagina: Configuracoes, titulo: 'Ajustes' },
  mentoria: { Pagina: Mentoria, titulo: 'Mentoria', soTarefix: true },
  'mentoria/missoes': { Pagina: Missoes, titulo: 'Biblioteca de missões', soTarefix: true },
  unidades: { Pagina: Unidades, titulo: 'Unidades' },
  'como-usar': { Pagina: ComoUsar, titulo: 'Como usar' },
  mais: { Pagina: Mais, titulo: 'Mais' },
  depoimento: { Pagina: Depoimento, titulo: 'Depoimento premiado' },
  renovar: { Pagina: Renovar, titulo: 'Renovar o Tarefix' },
  vendas: { Pagina: VendasHoje, titulo: 'Hoje', extrafix: true },
  'vendas/mes': { Pagina: VendasMes, titulo: 'Mês', extrafix: true },
  'vendas/catalogo': { Pagina: Catalogo, titulo: 'Catálogo', extrafix: true },
  'vendas/como-usar': { Pagina: ComoUsarExtrafix, titulo: 'Como usar', extrafix: true },
  'vendas/como-montar': { Pagina: ComoMontar, titulo: 'Aulas', extrafix: true },
  'plano-vendas': { Pagina: Planos, titulo: 'Planos', extrafix: true },
}

/** Telas com um id no caminho (colaborador, mentorado). */
const COM_ID: Record<string, Tela> = {
  colaboradores: { Pagina: Colaborador, titulo: 'Colaborador' },
  mentoria: { Pagina: Mentorado, titulo: 'Mentorado', soTarefix: true },
}

export type TelaAchada = Tela & { chave: string; params: Record<string, string> }

/** Acha a tela pelo caminho depois de /tarefix/painel (ex.: 'colaboradores/abc'). */
export function acharTela(caminho: string): TelaAchada | null {
  const partes = caminho.split('/').filter(Boolean).map((p) => decodeURIComponent(p))
  const chave = partes.join('/')
  if (FIXAS[chave]) return { ...FIXAS[chave], chave, params: {} }
  if (partes.length === 2 && COM_ID[partes[0]]) return { ...COM_ID[partes[0]], chave: `${partes[0]}/[id]`, params: { id: partes[1] } }
  return null
}
