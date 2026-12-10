/**
 * Unidades: um login, várias barbearias separadas (regras puras, sem banco).
 * A unidade aberta fica num cookie por aparelho; trocar passa pela rota
 * /tarefix/u/[id]?para=..., que confere se a unidade é do dono.
 */

import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { painelParaV2, v2ParaPainel } from '@/lib/tarefix/rotaV2'

/** Até quantas barbearias (principal + unidades) um dono pode ter. */
export const LIMITE_UNIDADES = 20

const PAINEL = '/tarefix/painel'

/** Destino interno seguro depois da troca (nada de outro site nem de sair do Tarefix). */
export function destinoSeguro(para: string | null | undefined): string {
  const p = String(para ?? '')
  // dentro do BarberMeta 2.0 o painel mora em /v2/tarefix e /v2/extrafix
  const doPainel = p.startsWith('/tarefix/') || p === '/v2/tarefix' || p.startsWith('/v2/tarefix/') || p.startsWith('/v2/tarefix?') || p === '/v2/extrafix' || p.startsWith('/v2/extrafix/') || p.startsWith('/v2/extrafix?')
  if (!doPainel || p.startsWith('//') || p.includes('\\') || p.includes('..') || /[\s<>"']/.test(p)) return PAINEL
  return p
}

const pareceId = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s) || /^[0-9a-f-]{16,}$/i.test(s) || /^\d+$/.test(s)

/**
 * Para onde ir ao trocar de unidade estando em `pathname`: a mesma tela, sem
 * o que é de uma barbearia só (o colaborador aberto, por exemplo). O Meu dia é
 * da principal, então quem troca de lá cai no Hoje da outra.
 */
export function paraDaTroca(pathname: string | null | undefined): string {
  // no 2.0: a mesma regra sobre o endereço do painel, e volta para o 2.0
  const doV2 = v2ParaPainel(String(pathname ?? ''))
  if (doV2) return painelParaV2(paraDaTroca(doV2)) ?? PAINEL
  const partes = String(pathname ?? '').split(/[?#]/)[0].split('/').filter(Boolean)
  if (partes[0] !== 'tarefix' || partes[1] !== 'painel') return PAINEL
  const resto = partes.slice(2)
  if (resto[0] === 'meu-dia') return PAINEL
  const fica: string[] = []
  for (const p of resto) {
    if (pareceId(p) || fica.length >= 2) break
    fica.push(p)
  }
  return fica.length ? `${PAINEL}/${fica.join('/')}` : PAINEL
}

/** Link que abre a unidade neste aparelho e vai para `para`. */
export function urlDaUnidade(id: string, para: string = PAINEL): string {
  return `/tarefix/u/${id}?para=${encodeURIComponent(destinoSeguro(para))}`
}

/** Nome da unidade (limpo) ou o erro para mostrar. */
export function validarNomeUnidade(nome: string | null | undefined): { ok: true; nome: string } | { ok: false; erro: string } {
  const n = String(nome ?? '').replace(/\s+/g, ' ').trim()
  if (n.length < 2) return { ok: false, erro: 'Dê um nome para a unidade (ex.: Unidade Centro).' }
  if (n.length > 60) return { ok: false, erro: 'Nome muito longo (até 60 letras).' }
  return { ok: true, nome: n }
}

/** Notificação do dono com várias barbearias: diz de qual unidade é. */
export function tituloDaUnidade(titulo: string, unidade: string | null | undefined): string {
  return unidade ? `${unidade} · ${titulo}` : titulo
}

/** Percentual das tarefas de hoje somando a equipe toda (null = sem tarefas hoje). */
export function percentualDaEquipe(placares: ({ pontos: number; pontosTotal: number } | null)[]): number | null {
  const validos = placares.filter((p): p is { pontos: number; pontosTotal: number } => Boolean(p && p.pontosTotal > 0))
  if (validos.length === 0) return null
  const feitos = validos.reduce((s, p) => s + p.pontos, 0)
  const total = validos.reduce((s, p) => s + p.pontosTotal, 0)
  return Math.round((feitos / total) * 100)
}

/**
 * Aviso para o dono com várias barbearias: o título diz de qual unidade é, o
 * toque abre o app já nela e a tag não se mistura com o mesmo aviso de outra
 * unidade (tags com id já são únicas e ficam como estão).
 * Sem `nomeUnidade` (dono com uma barbearia só), devolve a mensagem igual.
 */
export function mensagemDaUnidade<M extends { titulo: string; url: string; tag?: string }>(msg: M, empresaId: string, nomeUnidade: string | null | undefined): M {
  if (!nomeUnidade) return msg
  const temId = (t: string) => /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(t)
  return {
    ...msg,
    titulo: tituloDaUnidade(msg.titulo, nomeUnidade),
    url: msg.url.startsWith('/tarefix/painel') ? urlDaUnidade(empresaId, msg.url) : msg.url,
    ...(msg.tag && !temId(msg.tag) ? { tag: `${msg.tag}-u${empresaId.slice(0, 8)}` } : {}),
  }
}

// ── Unidade extra paga: por app, anual ──────────────────────────────────────
// Cada unidade comprada tem os apps que o dono escolheu (entre os que a conta
// principal tem) e vale 1 ano. As unidades antigas (sem apps escolhidos) têm
// todos os apps da principal e não vencem.

export type AppUnidade = 'tarefix' | 'extrafix'
export const APPS_UNIDADE: AppUnidade[] = ['tarefix', 'extrafix']
export const NOME_APP: Record<AppUnidade, string> = { tarefix: 'Tarefix', extrafix: 'Extrafix' }
/** Por ano: um app R$ 47; Tarefix + Extrafix (combo) R$ 67. */
export const PRECO_UNIDADE = { app: 4700, combo: 6700 }
/** Dias depois do vencimento em que a unidade ainda funciona (Pix atrasado). */
export const TOLERANCIA_UNIDADE_DIAS = 3
/** A renovação aparece quando faltam até estes dias. */
export const JANELA_RENOVACAO_DIAS = 30

/** Só apps válidos, sem repetir, na ordem Tarefix → Extrafix. */
export function limparApps(v: unknown): AppUnidade[] {
  const lista = Array.isArray(v) ? v : []
  return APPS_UNIDADE.filter((a) => lista.includes(a))
}

export function precoDaUnidade(apps: AppUnidade[]): number {
  const n = limparApps(apps).length
  return n >= 2 ? PRECO_UNIDADE.combo : n === 1 ? PRECO_UNIDADE.app : 0
}

/** Quanto custa pôr mais um app numa unidade (a diferença até o combo). */
export function precoParaAdicionar(atuais: AppUnidade[], novo: AppUnidade): number {
  const a = limparApps(atuais)
  if (a.includes(novo)) return 0
  return precoDaUnidade([...a, novo]) - precoDaUnidade(a)
}

/** "Tarefix + Extrafix" */
export const nomeDosApps = (apps: AppUnidade[]) => limparApps(apps).map((a) => NOME_APP[a]).join(' + ')

/** Quem compra só o Extrafix vê só a marca do Extrafix; o resto, a do Tarefix. */
export function marcaDosApps(apps: AppUnidade[]): AppUnidade {
  const a = limparApps(apps)
  return a.length === 1 && a[0] === 'extrafix' ? 'extrafix' : 'tarefix'
}

/** "R$ 47" */
export const reaisUnidade = (centavos: number) => `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: centavos % 100 ? 2 : 0 })}`

type ComValidade = { matriz_id?: string | null; unidade_ate?: string | null } | null | undefined

const diaUTC = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))

/** Dias até a unidade vencer (negativo: já venceu). null = não vence. */
export function diasParaVencer(e: ComValidade, hoje: string = hojeSP()): number | null {
  if (!e?.matriz_id || !e.unidade_ate) return null
  return Math.round((diaUTC(e.unidade_ate) - diaUTC(hoje)) / 86_400_000)
}

/** Venceu e passou a tolerância: a equipe para de usar e os avisos param. */
export function unidadeVencida(e: ComValidade, hoje: string = hojeSP()): boolean {
  return Boolean(e?.matriz_id && e.unidade_ate && somarDias(e.unidade_ate, TOLERANCIA_UNIDADE_DIAS) < hoje)
}

/** Já dá para renovar (vence em até 30 dias, ou venceu). */
export function precisaRenovar(e: ComValidade, hoje: string = hojeSP()): boolean {
  const d = diasParaVencer(e, hoje)
  return d !== null && d <= JANELA_RENOVACAO_DIAS
}

/** Nova validade: +1 ano a partir do vencimento (se ainda não venceu) ou de hoje. */
export function validadeDaUnidade(atual: string | null | undefined, hoje: string = hojeSP()): string {
  const base = atual && atual >= hoje ? atual : hoje
  const [a, m, d] = base.split('-').map(Number)
  const alvo = `${a + 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return m === 2 && d === 29 ? `${a + 1}-02-28` : alvo
}

/** "07/12/2027" */
export const dataDaUnidade = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`

/**
 * Oferta "app que falta + unidade": a conta tem só um app. Devolve o outro
 * (que entra na principal junto com a unidade nova com os dois), ou null.
 */
export function appDaOferta(appsDaConta: AppUnidade[]): AppUnidade | null {
  const tem = limparApps(appsDaConta)
  if (tem.length !== 1) return null
  return tem[0] === 'tarefix' ? 'extrafix' : 'tarefix'
}

/** Último dia em que a unidade vencida ainda funciona (a tolerância). */
export const ultimoDiaDaUnidade = (ate: string) => somarDias(ate, TOLERANCIA_UNIDADE_DIAS)
