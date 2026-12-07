import { avaliarAcesso, type ContaAcesso } from '@/lib/assinatura/acesso'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { LANCAMENTO, faseDoLancamento, momentoDoLancamento } from '@/lib/tarefix/extrafixLancamento'
import { lancamentoExtrafixNoAr, textoDoPopup } from '@/lib/tarefix/extrafixPopup'
import { ITEM } from '@/lib/compra/combo'

/**
 * OS APPS DA CONTA: BarberMeta, Tarefix e Extrafix com o mesmo login.
 * Regras puras: o que a conta tem, o que oferecer em cada painel, os textos e
 * os links. A consulta ao banco mora em lib/apps/conta.ts.
 *
 * Quem já é cliente de um app leva os outros pela loja de apps
 * (/comprar/apps): preço de cliente (o Extrafix sempre R$ 67) e desconto no
 * combo (lib/compra/combo).
 */
export type AppId = 'barbermeta' | 'tarefix' | 'extrafix'
export const ORDEM_DOS_APPS: AppId[] = ['barbermeta', 'tarefix', 'extrafix']

export type AppsDaConta = {
  barbermeta: boolean
  tarefix: boolean
  extrafix: boolean
  /** Tem cadastro no BarberMeta (mesmo vencido): compra o Tarefix por dentro do BarberMeta. */
  clienteBarbermeta: boolean
  /** Pediu o Tarefix pelo BarberMeta e o Pix está em análise: não oferece de novo. */
  tarefixEmAnalise: boolean
}

export const NOME_DO_APP: Record<AppId, string> = { barbermeta: 'BarberMeta', tarefix: 'Tarefix', extrafix: 'Extrafix' }
export const RESUMO_DO_APP: Record<AppId, string> = {
  barbermeta: 'Metas, ranking e premiação da equipe',
  tarefix: 'Tarefas da equipe com prova e horário',
  extrafix: 'Mais extras vendidos por barbeiro',
}

type EmpresaTarefix = { ativo?: boolean | null; tarefix?: boolean | null; tarefix_ate?: string | null; extrafix?: boolean | null; extrafix_ate?: string | null } | null

/** Junta o que veio do banco. Erro de leitura conta como "tem": melhor não ofertar do que ofertar o que a pessoa já paga. */
export function appsDasFontes(
  f: { usuario: ContaAcesso | null; erroUsuario?: boolean; temDono: boolean; empresa: EmpresaTarefix; erroTarefix?: boolean; licencaTarefix: string | null },
  agora: Date = new Date()
): AppsDaConta {
  const clienteBarbermeta = Boolean(f.usuario) || Boolean(f.erroUsuario)
  const barbermeta = Boolean(f.erroUsuario) || (f.usuario ? avaliarAcesso(f.usuario, agora).liberado : false)
  const empresaAtiva = f.temDono && Boolean(f.empresa) && f.empresa?.ativo !== false
  const tarefix = Boolean(f.erroTarefix) || (empresaAtiva && tarefixLiberado(f.empresa, hojeSP(agora)))
  const extrafix = Boolean(f.erroTarefix) || (empresaAtiva && extrafixLiberado(f.empresa, hojeSP(agora)))
  return { barbermeta, tarefix, extrafix, clienteBarbermeta, tarefixEmAnalise: !tarefix && f.licencaTarefix === 'pending' }
}

/** Em que ordem cada painel oferece os outros apps. Durante o lançamento, o Extrafix vem primeiro. */
export function ordemDeOferta(onde: AppId, agora: number = Date.now()): AppId[] {
  const base: Record<AppId, AppId[]> = {
    barbermeta: ['extrafix', 'tarefix'],
    tarefix: ['extrafix', 'barbermeta'],
    extrafix: ['barbermeta', 'tarefix'],
  }
  const ordem = base[onde]
  return lancamentoExtrafixNoAr(agora) && ordem.includes('extrafix') ? ['extrafix', ...ordem.filter((a) => a !== 'extrafix')] : ordem
}

/** Os apps que a conta ainda não tem, na ordem de oferta do painel (sem o próprio painel e sem o Tarefix em análise). */
export function appsQueFaltam(tem: AppsDaConta, onde: AppId, agora: number = Date.now()): AppId[] {
  return ordemDeOferta(onde, agora).filter((a) => a !== onde && !tem[a] && !(a === 'tarefix' && tem.tarefixEmAnalise))
}

export type SituacaoDoApp = 'aqui' | 'tem' | 'analise' | 'falta'
export function situacaoDoApp(app: AppId, tem: AppsDaConta, onde: AppId): SituacaoDoApp {
  if (app === onde) return 'aqui'
  if (tem[app]) return 'tem'
  if (app === 'tarefix' && tem.tarefixEmAnalise) return 'analise'
  return 'falta'
}

/** Onde cada app abre para quem já tem. */
export const LINK_ABRIR: Record<AppId, string> = { barbermeta: '/dashboard', tarefix: '/tarefix/painel', extrafix: '/tarefix/painel/vendas' }

export type Canal = 'menu' | 'popup' | 'card'

/**
 * Onde conhecer e comprar. O Tarefix de quem é cliente BarberMeta é comprado
 * por dentro do BarberMeta. O Extrafix, depois do lançamento, sai pela loja
 * de apps com o preço de cliente (R$ 67 sempre; a página pública é R$ 97).
 */
export function linkConhecer(app: AppId, tem: AppsDaConta, canal: Canal, onde: AppId, agora: number = Date.now()): string {
  const o = `${canal}-${onde}`
  if (app === 'barbermeta') return `/oferta?o=${o}`
  if (app === 'tarefix') return tem.clienteBarbermeta ? '/dashboard/tarefix' : '/tarefix/comprar'
  return faseDoLancamento(new Date(agora)) === 'depois' ? `/comprar/apps?apps=extrafix&o=${o}` : `/extrafix/comprar?o=${o}`
}

/** Loja de apps com os que faltam já marcados (o combo de cliente). */
export function linkCombo(apps: AppId[], canal: Canal, onde: AppId): string {
  return `/comprar/apps?apps=${apps.join(',')}&o=${canal}-${onde}-combo`
}

/** Origem gravada na medição (calc_eventos.origem, até 40 caracteres). */
export const origemDaMedicao = (canal: Canal, onde: AppId, app: AppId) => `${canal}-${onde}-${app}`

const reais = (centavos: number) => `R$ ${(centavos / 100).toFixed(2).replace('.', ',').replace(',00', '')}`

export type TextoOferta = { titulo: string; texto: string; botao: string }

/** Texto do popup. O Extrafix usa os textos do lançamento enquanto as vendas estão abertas. */
export function textoDaOferta(app: AppId, onde: AppId, agora: Date = new Date()): TextoOferta {
  if (app === 'extrafix') {
    const momento = momentoDoLancamento(agora)
    if (momento === 'aberto-ao-vivo' || momento === 'ultimas-horas') {
      const t = textoDoPopup(momento, onde === 'tarefix' ? 'tarefix' : 'barbermeta', agora)
      return { titulo: t.titulo, texto: t.texto, botao: t.botao }
    }
    return {
      titulo: 'Extrafix: mais extras vendidos',
      texto: `O celular lembra o barbeiro de oferecer os extras, com a frase pronta, e comemora cada venda. No fim do mês, a comissão de cada um sai pronta. Preço de cliente: ${reais(ITEM.extrafix.centavos)} por ano (fora, ${reais(LANCAMENTO.precoDepoisCentavos)}).`,
      botao: `Quero por ${reais(ITEM.extrafix.centavos)}`,
    }
  }
  if (app === 'tarefix')
    return {
      titulo: 'Tarefix: a rotina da equipe no piloto automático',
      texto: 'Tarefas da equipe no celular, com horário, prova com foto e um painel que mostra quem cumpriu. R$ 47 por ano, sem mensalidade.',
      botao: 'Conhecer o Tarefix',
    }
  return {
    titulo: 'BarberMeta: metas e ranking da sua equipe',
    texto: 'Metas, ranking e premiação dos barbeiros, com Brindoleta, Financeiro e Feedback Premiado. R$ 97 por 1 ano, pagamento único.',
    botao: 'Conhecer o BarberMeta',
  }
}

// ── Popup: no máximo 1 por dia, cada app até 3 vezes, some depois do clique ──
// Exceção: enquanto as vendas do lançamento do Extrafix estão abertas, o
// popup dele volta a cada 2 horas, sem limite e mesmo depois do clique (some
// quando a conta compra). Os outros apps esperam o lançamento acabar.
export const MAX_VISTOS = 3
export const INTERVALO_LANCAMENTO_MS = 2 * 60 * 60 * 1000
/** xfEm: quando o popup do Extrafix apareceu pela última vez (ms), para o intervalo do lançamento. */
export type EstadoOfertas = { dia: string; apps: Partial<Record<AppId, { vistos: number; clicou: boolean }>>; xfEm?: number }
export const ESTADO_VAZIO: EstadoOfertas = { dia: '', apps: {} }

export function lerEstadoOfertas(bruto: unknown): EstadoOfertas {
  if (!bruto || typeof bruto !== 'object') return ESTADO_VAZIO
  const b = bruto as { dia?: unknown; apps?: Record<string, { vistos?: unknown; clicou?: unknown }> }
  const apps: EstadoOfertas['apps'] = {}
  for (const a of ORDEM_DOS_APPS) {
    const e = b.apps?.[a]
    if (e) apps[a] = { vistos: Math.max(0, Math.floor(Number(e.vistos) || 0)), clicou: e.clicou === true }
  }
  const xfEm = Number((b as { xfEm?: unknown }).xfEm)
  return { dia: typeof b.dia === 'string' ? b.dia : '', apps, ...(Number.isFinite(xfEm) && xfEm > 0 ? { xfEm } : {}) }
}

/** Qual app o popup oferece hoje (null = nenhum). */
export function escolherOferta(tem: AppsDaConta, onde: AppId, estado: EstadoOfertas, hoje: string, agora: number = Date.now()): AppId | null {
  const faltam = appsQueFaltam(tem, onde, agora)
  // lançamento aberto: só o Extrafix, a cada 2 horas
  if (faltam.includes('extrafix') && faseDoLancamento(new Date(agora)) === 'aberto') {
    return agora - (estado.xfEm ?? 0) >= INTERVALO_LANCAMENTO_MS ? 'extrafix' : null
  }
  if (estado.dia === hoje) return null
  for (const app of faltam) {
    const e = estado.apps[app]
    if (!e?.clicou && (e?.vistos ?? 0) < MAX_VISTOS) return app
  }
  return null
}

export function marcarVisto(estado: EstadoOfertas, app: AppId, hoje: string, agora: number = Date.now()): EstadoOfertas {
  const e = estado.apps[app] ?? { vistos: 0, clicou: false }
  return { ...estado, dia: hoje, apps: { ...estado.apps, [app]: { ...e, vistos: e.vistos + 1 } }, ...(app === 'extrafix' ? { xfEm: agora } : {}) }
}

export function marcarClique(estado: EstadoOfertas, app: AppId): EstadoOfertas {
  const e = estado.apps[app] ?? { vistos: 0, clicou: false }
  return { ...estado, apps: { ...estado.apps, [app]: { ...e, clicou: true } } }
}
