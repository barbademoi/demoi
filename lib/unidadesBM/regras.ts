/**
 * UNIDADES DO BARBERMETA · regras puras (sem banco).
 *
 * Um login, várias barbearias. A aberta é `usuarios.barbearia_id`; a tabela
 * `barbearia_unidades` diz quais são do dono (supabase/migrations/
 * 202612070001_unidades_barbermeta.sql). A principal segue o acesso da conta;
 * cada unidade extra custa R$ 67 por ano e tem a validade dela.
 */

import { hojeSP, somarDias } from '@/lib/tarefix/datas'
import { dataDaUnidade, validadeDaUnidade, validarNomeUnidade } from '@/lib/tarefix/unidades'

export { validarNomeUnidade, validadeDaUnidade, dataDaUnidade }

/** R$ 67 por ano cada unidade extra. */
export const PRECO_UNIDADE_BM = 6700
/** Principal + unidades. */
export const LIMITE_UNIDADES_BM = 20
/** Dias de carência depois do vencimento (a mesma régua do acesso da conta). */
export const CARENCIA_UNIDADE_BM = 3
/** A renovação aparece em destaque 30 dias antes. */
export const JANELA_RENOVACAO_BM = 30

export type OrigemUnidadeBM = 'principal' | 'compra' | 'vinculo' | 'admin'

export type LinhaUnidadeBM = {
  barbearia_id: string
  principal: boolean
  ate: string | null
  origem: OrigemUnidadeBM | string
}

export type UnidadeBM = {
  id: string
  nome: string
  principal: boolean
  ate: string | null
  origem: string
  /** é a aberta agora */
  aberta: boolean
  /** passou da validade + carência: o painel dela fica trancado até renovar */
  vencida: boolean
  /** vence em até 30 dias (ou venceu): mostra o botão de renovar */
  renovar: boolean
  /** dias até vencer (negativo: venceu). null = sem prazo */
  dias: number | null
  /** a barbearia ainda não passou pelo cadastro inicial */
  configurar: boolean
}

const diaUTC = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))

/** Dias até a unidade vencer (negativo: venceu). null = sem prazo. */
export function diasParaVencerBM(ate: string | null | undefined, hoje: string = hojeSP()): number | null {
  if (!ate) return null
  return Math.round((diaUTC(ate) - diaUTC(hoje)) / 86_400_000)
}

/** Venceu e passou a carência. A principal e as sem prazo nunca vencem aqui. */
export function unidadeBMVencida(u: { principal?: boolean; ate?: string | null } | null | undefined, hoje: string = hojeSP()): boolean {
  if (!u || u.principal || !u.ate) return false
  return somarDias(u.ate, CARENCIA_UNIDADE_BM) < hoje
}

/** Já dá para renovar em destaque (vence em até 30 dias, ou venceu). */
export function renovarUnidadeBM(u: { principal?: boolean; ate?: string | null }, hoje: string = hojeSP()): boolean {
  if (u.principal) return false
  const d = diasParaVencerBM(u.ate, hoje)
  return d !== null && d <= JANELA_RENOVACAO_BM
}

/**
 * A lista que o dono vê: a principal primeiro, depois as outras por nome.
 * Conta sem linha nenhuma (nunca teve unidade) vira uma lista só com a
 * barbearia aberta, como principal.
 */
export function montarUnidadesBM(
  linhas: LinhaUnidadeBM[],
  barbearias: { id: string; nome: string | null; onboarding_completo?: boolean | null }[],
  abertaId: string | null,
  hoje: string = hojeSP()
): UnidadeBM[] {
  const porId = new Map(barbearias.map((b) => [b.id, b]))
  const base: LinhaUnidadeBM[] = linhas.length
    ? linhas
    : abertaId
      ? [{ barbearia_id: abertaId, principal: true, ate: null, origem: 'principal' }]
      : []
  const lista = base
    .filter((l) => porId.has(l.barbearia_id))
    .map((l): UnidadeBM => {
      const b = porId.get(l.barbearia_id)!
      return {
        id: l.barbearia_id,
        nome: (b.nome ?? '').trim() || 'Barbearia',
        principal: l.principal,
        ate: l.principal ? null : l.ate,
        origem: String(l.origem),
        aberta: l.barbearia_id === abertaId,
        vencida: unidadeBMVencida(l, hoje),
        renovar: renovarUnidadeBM(l, hoje),
        dias: l.principal ? null : diasParaVencerBM(l.ate, hoje),
        configurar: b.onboarding_completo === false,
      }
    })
  return lista.sort((a, b) => (a.principal === b.principal ? a.nome.localeCompare(b.nome, 'pt-BR') : a.principal ? -1 : 1))
}

/** "vence em 12 dias", "venceu há 2 dias", "até 07/12/2027", "sem prazo". */
export function textoDaValidadeBM(u: Pick<UnidadeBM, 'principal' | 'ate' | 'dias' | 'vencida'>): string {
  if (u.principal) return 'Principal · segue o acesso da sua conta'
  if (!u.ate || u.dias === null) return 'Sem prazo'
  if (u.vencida) return `Venceu em ${dataDaUnidade(u.ate)}`
  if (u.dias < 0) return `Venceu em ${dataDaUnidade(u.ate)} · renove em até ${CARENCIA_UNIDADE_BM + u.dias + 1} dia${CARENCIA_UNIDADE_BM + u.dias + 1 === 1 ? '' : 's'}`
  if (u.dias === 0) return 'Vence hoje'
  if (u.dias <= JANELA_RENOVACAO_BM) return `Vence em ${u.dias} dia${u.dias === 1 ? '' : 's'} (${dataDaUnidade(u.ate)})`
  return `Até ${dataDaUnidade(u.ate)}`
}

/** "R$ 67" */
export const reaisBM = (centavos: number) => `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: centavos % 100 ? 2 : 0 })}`

/** Destino seguro depois de trocar de unidade (só caminhos do painel). */
export function destinoDaTrocaBM(para: string | null | undefined): string {
  const p = String(para ?? '')
  return /^\/dashboard(\/[a-z0-9\-/]*)?$/i.test(p) ? p : '/dashboard'
}

/** O que o pedido da unidade do BarberMeta guarda (vendas.detalhes). */
export type DetalhesUnidadeBM = {
  tipo: 'unidade-bm'
  acao: 'nova' | 'renovar'
  /** nome da unidade (nova) ou o nome dela quando renovou */
  nome: string
  /** renovar: a unidade; nova: preenchido quando a liberação criou */
  barbearia_id?: string | null
  /** validade depois de liberada */
  ate?: string | null
  /** já liberada (repetir a liberação não cria outra nem soma outro ano) */
  feito?: boolean
}

export function ehDetalhesUnidadeBM(d: unknown): d is DetalhesUnidadeBM {
  return Boolean(d && typeof d === 'object' && (d as { tipo?: unknown }).tipo === 'unidade-bm')
}
