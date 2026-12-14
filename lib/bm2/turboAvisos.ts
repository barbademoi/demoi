/**
 * BARBERMETA 2.0 · avisos das vendas do Turbo pelo próprio 2.0.
 *
 * Com o Turbo ligado, a venda avisa o dono e o barbeiro nos aparelhos do 2.0
 * (push_inscricoes.origem = 'bm2'), não mais no app de vendas antigo. Quem
 * ainda não ligou os avisos do 2.0 continua recebendo pelo app antigo: quem
 * chama manda por lá quando aqui volta `false`.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { configPush, type ConfigPush } from '@/lib/push/config'
import type { Inscricao } from '@/lib/push/enviar'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'


export type TextoAviso = { titulo: string; corpo: string }

/** "Avisos de venda" ligado nos Ajustes do dono (padrão: ligado). */
async function avisosDeVendaLigados(empresaId: string): Promise<boolean> {
  try {
    const { createTarefixAdmin } = await import('@/lib/tarefix/supabase/admin')
    const { tiposLigados } = await import('@/lib/tarefix/push')
    const { data } = await createTarefixAdmin().from('empresas').select('push_tipos').eq('id', empresaId).maybeSingle()
    return tiposLigados((data as { push_tipos?: unknown } | null)?.push_tipos).extra !== false
  } catch {
    return true
  }
}

/**
 * Manda o aviso da venda pelo 2.0. `chave` identifica o fato (ex.: "venda:<id>"):
 * o mesmo aviso nunca sai duas vezes para o mesmo aparelho.
 * Devolve se chegou a algum aparelho do dono e do barbeiro.
 */
export async function avisarVendaPelo2(o: {
  empresaId: string
  colaboradorId: string
  /** já conhecidos (tela do barbeiro no 2.0): economiza a busca */
  barbeariaId?: string
  barbeiroId?: string
  codigo?: string
  dono?: TextoAviso | null
  barbeiro?: TextoAviso | null
  chave: string
}): Promise<{ dono: boolean; barbeiro: boolean }> {
  const fora = { dono: false, barbeiro: false }
  try {
    const admin = createAdminClient()
    const quem = o.barbeariaId
      ? { barbeariaId: o.barbeariaId, barbeiroId: o.barbeiroId ?? null, codigo: o.codigo ?? null }
      : await (await import('./turboServidor')).barbeiroDoVendedor(o.empresaId, o.colaboradorId)
    if (!quem) return fora
    const cfg = await configPush(admin)
    if (!cfg) return fora
    const aparelhos = await aparelhosBm2(admin, quem.barbeariaId)
    // o dono desligou os avisos de venda (Ajustes): nada para ele, nem aqui nem no app antigo
    const avisaDono = o.dono ? await avisosDeVendaLigados(o.empresaId) : false
    let dono = false
    if (o.dono && avisaDono) {
      for (const [destino, lista] of Array.from(aparelhos.entries())) {
        if (!destino.startsWith('dono:')) continue
        const ok = await enviarUmaVez({
          admin, cfg, barbeariaId: quem.barbeariaId, destino, tipo: 'bm2-venda', marco: `dono-${o.chave}`, aparelhos: lista,
          mensagem: { ...o.dono, url: '/v2/extrafix', tag: `venda-${o.chave}` },
        }).catch(() => false)
        dono = dono || ok
      }
    }
    let barbeiro = false
    if (o.barbeiro && quem.barbeiroId) {
      const destino = `barbeiro:${quem.barbeiroId}`
      barbeiro = await enviarUmaVez({
        admin, cfg, barbeariaId: quem.barbeariaId, destino, tipo: 'bm2-venda', marco: `eu-${o.chave}`, aparelhos: aparelhos.get(destino) ?? [],
        mensagem: { ...o.barbeiro, url: quem.codigo ? `/b2/${encodeURIComponent(quem.codigo)}/vendas` : '/', tag: `venda-eu-${o.chave}` },
      }).catch(() => false)
    }
    return { dono, barbeiro }
  } catch (e) {
    console.error('[turbo] aviso da venda pelo 2.0:', e)
    return fora
  }
}

/* ====================================================================== */
/* Avisos agendados (dicas de venda, fechamento das 20h) pelo 2.0          */
/* ====================================================================== */

/** Os aparelhos do 2.0 de uma empresa de vendas com o Turbo ligado. */
export type Turbo2 = {
  barbeariaId: string
  cfg: ConfigPush
  aparelhos: Map<string, Inscricao[]>
  /** colaborador do app de vendas → barbeiro do 2.0 */
  porColab: Map<string, { barbeiroId: string; codigo: string | null }>
}

/** Turbo ligado e com algum aparelho do 2.0? Senão, null (tudo segue pelo app de vendas). */
export async function turbo2DaEmpresa(empresaId: string): Promise<Turbo2 | null> {
  try {
    const { barbeirosDoTurbo } = await import('./turboServidor')
    const t = await barbeirosDoTurbo(empresaId)
    if (!t) return null
    const admin = createAdminClient()
    const cfg = await configPush(admin)
    if (!cfg) return null
    const aparelhos = await aparelhosBm2(admin, t.barbeariaId)
    if (!aparelhos.size) return null
    return { barbeariaId: t.barbeariaId, cfg, aparelhos, porColab: t.porColab }
  } catch (e) {
    console.error('[turbo] aparelhos do 2.0:', e)
    return null
  }
}

/** Colaboradores do app de vendas que têm o aviso do 2.0 ligado. */
export function colabsComAviso2(t: Turbo2 | null): string[] {
  if (!t) return []
  return Array.from(t.porColab.entries())
    .filter(([, b]) => (t.aparelhos.get(`barbeiro:${b.barbeiroId}`) ?? []).length > 0)
    .map(([c]) => c)
}

/** O dono tem algum aparelho do 2.0? */
export function donoComAviso2(t: Turbo2 | null): boolean {
  return Boolean(t && Array.from(t.aparelhos.keys()).some((d) => d.startsWith('dono:')))
}

/** Manda para o barbeiro pelo 2.0 (abre a tela de vendas dele). Uma vez por `marco`. */
export async function mandarAoBarbeiro2(t: Turbo2 | null, colaboradorId: string, tipo: string, marco: string, m: TextoAviso & { tag: string }): Promise<boolean> {
  const b = t?.porColab.get(colaboradorId)
  if (!t || !b) return false
  const destino = `barbeiro:${b.barbeiroId}`
  const lista = t.aparelhos.get(destino) ?? []
  if (!lista.length) return false
  return enviarUmaVez({
    admin: createAdminClient(), cfg: t.cfg, barbeariaId: t.barbeariaId, destino, tipo, marco, aparelhos: lista,
    mensagem: { titulo: m.titulo, corpo: m.corpo, tag: m.tag, url: b.codigo ? `/b2/${encodeURIComponent(b.codigo)}/vendas` : '/' },
  }).catch(() => false)
}

/** Manda para todos os aparelhos do dono no 2.0 (abre o Turbo). Uma vez por `marco`. */
export async function mandarAoDono2(t: Turbo2 | null, tipo: string, marco: string, m: TextoAviso & { tag: string }, url = '/v2/extrafix'): Promise<boolean> {
  if (!t) return false
  let ok = false
  for (const [destino, lista] of Array.from(t.aparelhos.entries())) {
    if (!destino.startsWith('dono:')) continue
    const r = await enviarUmaVez({ admin: createAdminClient(), cfg: t.cfg, barbeariaId: t.barbeariaId, destino, tipo, marco, aparelhos: lista, mensagem: { titulo: m.titulo, corpo: m.corpo, tag: m.tag, url } }).catch(() => false)
    ok = ok || r
  }
  return ok
}
