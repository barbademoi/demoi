/**
 * BARBERMETA 2.0 · gerente, parte de vender, no servidor: lê o que as regras
 * de `vender.ts` precisam e põe as mensagens na lista do dia.
 *
 *   - Prova de 90 dias: todo dia, enquanto estiver entre 90 e 150 dias de
 *     BarberMeta ligado (o marco 'prova:90' não deixa repetir).
 *   - Ponte para a mentoria: nos 5 primeiros dias do ciclo, se os 3 meses
 *     fechados ficaram abaixo do bronze e não houve oferta nos últimos 90
 *     dias. Nunca na barbearia do próprio admin.
 */
import type { PainelDono } from './dono'
import type { MensagemGerente } from './gerente'
import { provaDe90Dias, ponteMentoria, naJanelaDaProva, DIAS_ENTRE_OFERTAS, MESES_ABAIXO, type MesMeta } from './vender'
import { valoresDoMes, donosReais } from './fase3'
import { cicloAnterior, type Ciclo } from './gerenteServidor'
import { ORIGEM_ADMIN2 } from './acesso'
import { nomeDoMes } from './formato'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { campanhaAberta } from '@/lib/depoimentos/regras'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

const antesDe = (a: Ciclo, b: Ciclo) => a.ano < b.ano || (a.ano === b.ano && a.mes < b.mes)
const rotulo = (c: Ciclo) => `${nomeDoMes(c.mes)}${c.ano !== new Date().getUTCFullYear() ? ` de ${c.ano}` : ''}`

/** Os n ciclos antes de `c` (do mais antigo ao mais novo). */
function ciclosAntes(c: Ciclo, n: number): Ciclo[] {
  const r: Ciclo[] = []
  let x = c
  for (let i = 0; i < n; i++) { x = cicloAnterior(x); r.unshift(x) }
  return r
}

// ─────────────────────────────────────────────────────────────────────────────
// Prova de 90 dias
// ─────────────────────────────────────────────────────────────────────────────

/** Algum dono da barbearia já mandou depoimento? E a campanha está aberta? */
async function situacaoDepoimento(admin: Admin, barbeariaId: string): Promise<{ jaTem: boolean; aberta: boolean }> {
  try {
    const donos = await donosReais(admin, barbeariaId)
    const tf = createTarefixAdmin()
    const [meus, escolhidos] = await Promise.all([
      donos.length ? tf.from('depoimentos').select('id', { count: 'exact', head: true }).in('user_id', donos) : Promise.resolve({ count: 0 }),
      tf.from('depoimentos').select('id', { count: 'exact', head: true }).eq('status', 'escolhido'),
    ])
    return { jaTem: (meus.count ?? 0) > 0, aberta: campanhaAberta(escolhidos.count ?? 0) }
  } catch (e) {
    console.error('[bm2] vender/depoimento:', e)
    return { jaTem: false, aberta: false }
  }
}

async function prova(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const { data } = await admin.from('bm2_barbearias').select('ativado_em').eq('barbearia_id', p.barbearia.id).maybeSingle()
  const ativadoEm = String(data?.ativado_em ?? '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ativadoEm) || !naJanelaDaProva(ativadoEm, p.calendario.hojeIso)) return

  // O mês em que ligou fica de fora (é metade antes, metade depois).
  const ligou: Ciclo = { mes: Number(ativadoEm.slice(5, 7)), ano: Number(ativadoEm.slice(0, 4)) }
  const atual: Ciclo = { mes: p.ciclo.mes, ano: p.ciclo.ano }
  const antes = ciclosAntes(ligou, 3)
  const depois: Ciclo[] = []
  for (let c = cicloAnterior(atual); antesDe(ligou, c); c = cicloAnterior(c)) depois.unshift(c)
  if (depois.length < 2) return

  const valor = async (c: Ciclo) => ({ nome: rotulo(c), valor: (await valoresDoMes(admin, p.barbearia.id, c.mes, c.ano)).casa })
  const [vA, vD, dep] = await Promise.all([
    Promise.all(antes.map(valor)),
    Promise.all(depois.map(valor)),
    situacaoDepoimento(admin, p.barbearia.id),
  ])
  const m = provaDe90Dias({
    barbearia: p.barbearia.nome,
    ativadoEm,
    hojeIso: p.calendario.hojeIso,
    antes: vA,
    depois: vD,
    jaTemDepoimento: dep.jaTem,
    campanhaAberta: dep.aberta,
  })
  if (m) msgs.push(m)
}

// ─────────────────────────────────────────────────────────────────────────────
// Ponte para a mentoria
// ─────────────────────────────────────────────────────────────────────────────

/** A barbearia do próprio admin (a que tem o login Admin 2) não recebe oferta. */
async function ehDoAdmin(admin: Admin, barbeariaId: string): Promise<boolean> {
  const { count } = await admin.from('usuarios').select('id', { count: 'exact', head: true })
    .eq('barbearia_id', barbeariaId).eq('origem', ORIGEM_ADMIN2)
  return (count ?? 0) > 0
}

async function ofertaRecente(admin: Admin, barbeariaId: string, hojeIso: string): Promise<boolean> {
  const desde = new Date(Date.parse(`${hojeIso}T12:00:00Z`) - DIAS_ENTRE_OFERTAS * 86_400_000).toISOString()
  const { count } = await admin.from('bm2_mensagens').select('id', { count: 'exact', head: true })
    .eq('barbearia_id', barbeariaId).eq('tipo', 'mentoria-dono').gte('criada_em', desde)
  return (count ?? 0) > 0
}

/** A página de compra da mentoria (ou da consultoria) quando está no ar. */
async function produtoMentoria(): Promise<{ nome: string; href: string } | null> {
  try {
    const { data } = await createTarefixAdmin().from('produtos_avulsos')
      .select('slug, nome').eq('ativo', true).eq('checkout', true)
    const lista = (data ?? []) as { slug: string; nome: string }[]
    const achar = (re: RegExp) => lista.find((x) => re.test(`${x.slug} ${x.nome}`.toLowerCase()))
    const p = achar(/mentoria/) ?? achar(/consultoria/)
    return p ? { nome: p.nome, href: `/comprar/p/${p.slug}` } : null
  } catch (e) {
    console.error('[bm2] vender/produto:', e)
    return null
  }
}

async function mentoria(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const id = p.barbearia.id
  if (await ehDoAdmin(admin, id)) return
  if (await ofertaRecente(admin, id, p.calendario.hojeIso)) return

  const ciclos = ciclosAntes({ mes: p.ciclo.mes, ano: p.ciclo.ano }, MESES_ABAIXO)
  const { data } = await admin.from('metas').select('mes, ano, meta_coletiva, meta_coletiva_bronze')
    .eq('barbearia_id', id).gte('ano', ciclos[0].ano)
  const metas = (data ?? []) as { mes: number; ano: number; meta_coletiva: number | null; meta_coletiva_bronze: number | null }[]
  const metaDo = (c: Ciclo) => {
    const m = metas.find((x) => x.mes === c.mes && x.ano === c.ano)
    return Number(m?.meta_coletiva_bronze) > 0 ? Number(m?.meta_coletiva_bronze) : Number(m?.meta_coletiva) || 0
  }
  if (!ciclos.every((c) => metaDo(c) > 0)) return

  const meses: MesMeta[] = await Promise.all(ciclos.map(async (c) => ({
    nome: rotulo(c), mes: c.mes, ano: c.ano, meta: metaDo(c),
    valor: (await valoresDoMes(admin, id, c.mes, c.ano)).casa,
  })))
  // Só busca o produto quando a oferta vai mesmo sair.
  if (!meses.every((m) => m.valor > 0 && m.valor < m.meta)) return
  const m = ponteMentoria({ meses, produto: await produtoMentoria(), whatsapp: ZAP_SUPORTE_COMPRA })
  if (m) msgs.push(m)
}

export async function acrescentarVender(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const i = p.calendario.indiceHoje
  if (i < 0) return
  const partes: Promise<void>[] = [prova(admin, p, msgs)]
  if (i <= 4) partes.push(mentoria(admin, p, msgs))
  const r = await Promise.allSettled(partes)
  for (const x of r) if (x.status === 'rejected') console.error('[bm2] vender:', x.reason)
}
