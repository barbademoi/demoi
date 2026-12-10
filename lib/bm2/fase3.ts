/**
 * BARBERMETA 2.0 · FASE 3 · leituras do banco (só servidor).
 *
 * Quem chama já conferiu o acesso: o dono pelo /v2 (quemEhDonoBm2 ou o layout)
 * e o barbeiro pelo link dele (carregarBaseBarbeiro). Por isso aqui se usa o
 * cliente de serviço, SEMPRE filtrando pela barbearia (e pelo barbeiro, quando
 * é a tela dele). As contas estão em ./fase3Regras.
 */
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { carregarMesDono } from '@/lib/tarefix/mesDono'
import { anoMesDe, hojeSP } from '@/lib/tarefix/datas'
import { naturezaDe, cheioDe, type ItemPlano } from '@/lib/tarefix/planoVendasRegras'
import type { Empresa } from '@/lib/tarefix/tipos'
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { fatorMesmoPeriodo } from '@/lib/mesmoPeriodo'
import { ORIGEM_ADMIN2 } from './acesso'
import { carregarPainelDaBarbearia, lerBarbeariaPorId, type PainelDono } from './dono'
import { montarContextoIa } from './contextoIa'
import { temIa, gerarDiagnostico, ErroIa } from './ia'
import { usosHoje, registrarUsoIa, LIMITE_DIARIO } from './servidor'
import { projetarSonho, type Sonho, type ProjecaoSonho } from './sonho'
import {
  casarPorNome, compararAnoPassado, diagnosticoPorRegras, segundaDaSemana,
  type ComparacaoAnoPassado, type Diagnostico,
} from './fase3Regras'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

// ═══════════════════════════════════════════════════════════════════════════
// MESMO MÊS DO ANO PASSADO
// ═══════════════════════════════════════════════════════════════════════════

export interface AnoPassado {
  mes: number
  ano: number
  casa: ComparacaoAnoPassado | null
  porBarbeiro: Record<string, ComparacaoAnoPassado | null>
}

/** Fração do ciclo que já passou (dias corridos, hoje não conta como fechado). */
export function fatorDoPainel(p: PainelDono): number {
  const total = p.calendario.dias.length
  const decorridos = p.calendario.indiceHoje >= 0 ? p.calendario.indiceHoje + 1 : total
  return fatorMesmoPeriodo({ decorridosInclusive: decorridos, totalDoCiclo: total })
}

/**
 * O mesmo mês do ano passado no mesmo ponto. A casa só compara número do mesmo
 * tipo: se hoje o valor da casa é o faturamento lançado, o ano passado também
 * precisa ter faturamento lançado; se é a soma da equipe, compara com a soma.
 */
export async function carregarAnoPassado(db: Db, barbeariaId: string, mes: number, ano: number, atual: { casa: number; porBarbeiro: Record<string, number>; fonte?: 'faturamento' | 'equipe' }, fator: number): Promise<AnoPassado | null> {
  const anoAntes = ano - 1
  if (anoAntes < 2024) return null
  const [{ data: lanc }, { data: meta }] = await Promise.all([
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', anoAntes),
    db.from('metas').select('faturamento_acumulado').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', anoAntes).maybeSingle(),
  ])
  const linhas = (lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | string | null }[]
  const soma = linhas.reduce((s, l) => s + (Number(l.comissao_acumulada) || 0), 0)
  const fat = Number(meta?.faturamento_acumulado) || 0
  const casaCheia = atual.fonte === 'faturamento' ? fat : atual.fonte === 'equipe' ? soma : fat > 0 ? fat : soma
  if (casaCheia <= 0 && soma <= 0) return null
  const porBarbeiro: Record<string, ComparacaoAnoPassado | null> = {}
  for (const l of linhas) {
    porBarbeiro[l.barbeiro_id] = compararAnoPassado(atual.porBarbeiro[l.barbeiro_id] ?? 0, Number(l.comissao_acumulada) || 0, fator)
  }
  return { mes, ano: anoAntes, casa: casaCheia > 0 ? compararAnoPassado(atual.casa, casaCheia, fator) : null, porBarbeiro }
}

/** Valor cheio do mesmo mês do ano passado (para a meta sugerida do próximo mês). */
export async function valoresDoMes(db: Db, barbeariaId: string, mes: number, ano: number): Promise<{ casa: number; porBarbeiro: Record<string, number>; fonte: 'faturamento' | 'equipe'; faturamento: number; soma: number }> {
  const [{ data: lanc }, { data: meta }] = await Promise.all([
    db.from('lancamentos').select('barbeiro_id, comissao_acumulada').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano),
    db.from('metas').select('faturamento_acumulado').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano).maybeSingle(),
  ])
  const porBarbeiro: Record<string, number> = {}
  let soma = 0
  for (const l of (lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | string | null }[]) {
    const v = Number(l.comissao_acumulada) || 0
    porBarbeiro[l.barbeiro_id] = v
    soma += v
  }
  const faturamento = Number(meta?.faturamento_acumulado) || 0
  return { casa: faturamento > 0 ? faturamento : soma, porBarbeiro, fonte: faturamento > 0 ? 'faturamento' : 'equipe', faturamento, soma }
}

// ═══════════════════════════════════════════════════════════════════════════
// META DOS SONHOS
// ═══════════════════════════════════════════════════════════════════════════

type LinhaSonho = {
  barbeiro_id: string; titulo: string; valor_alvo: number | string; guardar_por_mes: number | string
  guardado: number | string; mostrar_dono: boolean; apoio_dono: string | null; atualizado_em: string | null
}

function sonhoDaLinha(l: LinhaSonho): Sonho {
  return {
    titulo: l.titulo,
    valorAlvo: Number(l.valor_alvo) || 0,
    guardarPorMes: Number(l.guardar_por_mes) || 0,
    guardado: Number(l.guardado) || 0,
    mostrarDono: !!l.mostrar_dono,
    apoioDono: l.apoio_dono ?? null,
    atualizadoEm: l.atualizado_em ?? null,
  }
}

export async function lerSonho(db: Db, barbeiroId: string): Promise<(Sonho & { projecao: ProjecaoSonho }) | null> {
  const { data } = await db.from('bm2_sonhos').select('*').eq('barbeiro_id', barbeiroId).maybeSingle()
  if (!data) return null
  const s = sonhoDaLinha(data as LinhaSonho)
  return { ...s, projecao: projetarSonho(s) }
}

/** Os sonhos que os barbeiros deixaram o dono ver. */
export async function lerSonhosDaBarbearia(db: Db, barbeariaId: string): Promise<Map<string, Sonho & { projecao: ProjecaoSonho }>> {
  const { data } = await db.from('bm2_sonhos').select('*').eq('barbearia_id', barbeariaId).eq('mostrar_dono', true)
  const m = new Map<string, Sonho & { projecao: ProjecaoSonho }>()
  for (const l of (data ?? []) as LinhaSonho[]) {
    const s = sonhoDaLinha(l)
    m.set(l.barbeiro_id, { ...s, projecao: projetarSonho(s) })
  }
  return m
}

// ═══════════════════════════════════════════════════════════════════════════
// DIAGNÓSTICO DA SEMANA
// ═══════════════════════════════════════════════════════════════════════════

export interface DiagnosticoSalvo extends Diagnostico { semana: string; fonte: 'ia' | 'regras'; criadoEm: string }

export async function lerDiagnostico(db: Db, barbeariaId: string, semana: string): Promise<DiagnosticoSalvo | null> {
  const { data } = await db.from('bm2_diagnosticos').select('semana, fatos, acao, fonte, criado_em').eq('barbearia_id', barbeariaId).eq('semana', semana).maybeSingle()
  if (!data) return null
  return {
    semana: String(data.semana).slice(0, 10),
    fatos: Array.isArray(data.fatos) ? (data.fatos as unknown[]).map(String) : [],
    acao: String(data.acao ?? ''),
    fonte: data.fonte === 'ia' ? 'ia' : 'regras',
    criadoEm: String(data.criado_em),
  }
}

/**
 * Gera e grava o diagnóstico da semana. Tenta a IA (dentro do limite do dia);
 * se ela não estiver ligada ou falhar, usa as regras. Nunca deixa sem nada.
 */
export async function gerarESalvarDiagnostico(db: Db, p: PainelDono, opts: { usuarioId: string | null; semIa?: boolean }): Promise<DiagnosticoSalvo> {
  const semana = segundaDaSemana(p.calendario.hojeIso)
  let d: Diagnostico = diagnosticoPorRegras(p)
  let fonte: 'ia' | 'regras' = 'regras'
  if (!opts.semIa && temIa() && (await usosHoje(p.barbearia.id, 'diagnostico')) < LIMITE_DIARIO.diagnostico) {
    try {
      const r = await gerarDiagnostico(montarContextoIa(p))
      d = r.diagnostico
      fonte = 'ia'
      await registrarUsoIa({ barbeariaId: p.barbearia.id, usuarioId: opts.usuarioId, tipo: 'diagnostico', uso: r.uso, ok: true })
    } catch (e) {
      await registrarUsoIa({ barbeariaId: p.barbearia.id, usuarioId: opts.usuarioId, tipo: 'diagnostico', uso: null, ok: false })
      if (!(e instanceof ErroIa)) console.error('[bm2] diagnóstico IA:', e)
    }
  }
  const criadoEm = new Date().toISOString()
  await db.from('bm2_diagnosticos').upsert(
    { barbearia_id: p.barbearia.id, semana, fatos: d.fatos, acao: d.acao, fonte, criado_em: criadoEm },
    { onConflict: 'barbearia_id,semana' },
  )
  return { ...d, semana, fonte, criadoEm }
}

// ═══════════════════════════════════════════════════════════════════════════
// PLACAR DOS 3 APPS (BarberMeta + Tarefix + Extrafix)
// ═══════════════════════════════════════════════════════════════════════════

/** As contas de dono de verdade da barbearia (sem o admin 2). */
export async function donosReais(db: Db, barbeariaId: string): Promise<string[]> {
  const [a, b] = await Promise.all([
    db.from('usuarios').select('id, origem').eq('barbearia_id', barbeariaId),
    db.from('barbearia_unidades').select('usuario_id').eq('barbearia_id', barbeariaId),
  ])
  const ids = [
    ...((a.data ?? []) as { id: string; origem: string | null }[]).filter((u) => u.origem !== ORIGEM_ADMIN2).map((u) => u.id),
    ...((b.data ?? []) as { usuario_id: string }[]).map((u) => u.usuario_id),
  ]
  return Array.from(new Set(ids))
}

/** A empresa do Tarefix/Extrafix do dono (a que está aberta no login dele). */
export async function empresaDoDono(db: Db, barbeariaId: string): Promise<Empresa | null> {
  const donos = await donosReais(db, barbeariaId)
  if (donos.length === 0) return null
  const tf = createTarefixAdmin()
  const { data: d } = await tf.from('donos').select('id, empresa_id').in('id', donos).limit(1)
  const empresaId = (d ?? [])[0]?.empresa_id as string | undefined
  if (!empresaId) return null
  const { data: emp } = await tf.from('empresas').select('*').eq('id', empresaId).maybeSingle()
  return (emp as Empresa | null) ?? null
}

export interface LinhaPlacar {
  barbeiroId: string
  nome: string
  foto: string | null
  meta: { pct: number; faixa: string | null; valor: number }
  colaborador: { id: string; nome: string; automatico: boolean } | null
  tarefas: { pct: number; feitas: number; total: number } | null
  vendas: { quantidade: number; valor: number; produtos: number } | null
  /** Nota única de 0 a 100: média do que existe (meta, tarefas e vendas contra a meta do plano). */
  nota: number | null
}

export interface PlacarApps {
  empresa: { id: string; nome: string; temTarefix: boolean; temExtrafix: boolean } | null
  colaboradores: { id: string; nome: string }[]
  linhas: LinhaPlacar[]
  anoMes: string
}

export async function carregarPlacarApps(db: Db, p: PainelDono, opcoes: { tarefas?: boolean } = {}): Promise<PlacarApps> {
  const hoje = hojeSP()
  const anoMes = anoMesDe(hoje)
  const empresa = await empresaDoDono(db, p.barbearia.id)
  const base = p.equipe.map((b) => ({
    barbeiroId: b.id, nome: b.nome, foto: b.foto,
    meta: { pct: Math.round(b.situacao.pctTopo || 0), faixa: b.situacao.atingida, valor: b.valor },
  }))
  if (!empresa) {
    return { empresa: null, colaboradores: [], anoMes, linhas: base.map((x) => ({ ...x, colaborador: null, tarefas: null, vendas: null, nota: x.meta.pct > 0 ? Math.min(100, x.meta.pct) : null })) }
  }
  const emp = empresa as Empresa & Record<string, unknown>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const temTarefix = emp.ativo !== false && tarefixLiberado(emp as any, hoje)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const temExtrafix = emp.ativo !== false && extrafixLiberado(emp as any, hoje)
  const tf = createTarefixAdmin()

  const [{ data: colabsRaw }, { data: vinc }] = await Promise.all([
    tf.from('colaboradores').select('id, nome').eq('empresa_id', empresa.id).eq('ativo', true).eq('eh_dono', false).order('nome'),
    db.from('bm2_vinculos_apps').select('barbeiro_id, colaborador_id').eq('barbearia_id', p.barbearia.id),
  ])
  const colaboradores = ((colabsRaw ?? []) as { id: string; nome: string }[])
  const escolhas = new Map<string, string | null>(((vinc ?? []) as { barbeiro_id: string; colaborador_id: string | null }[]).map((v) => [v.barbeiro_id, v.colaborador_id]))
  const casados = casarPorNome(p.equipe.map((b) => ({ id: b.id, nome: b.nome })), colaboradores, escolhas)

  // Tarefix: o mesmo resumo do mês que o painel do Tarefix mostra.
  const tarefasPor = new Map<string, { pct: number; feitas: number; total: number }>()
  if (temTarefix && opcoes.tarefas !== false && colaboradores.length > 0) {
    try {
      const mes = await carregarMesDono(empresa, anoMes)
      for (const l of mes.linhas) {
        if (l.placar) tarefasPor.set(l.colaborador_id, { pct: l.placar.percentual, feitas: l.placar.feitas, total: l.placar.total })
      }
    } catch (e) {
      console.error('[bm2] placar tarefix:', e)
    }
  }

  // Extrafix: vendas do mês (valor cheio, nunca comissão) e quantas são produto.
  const vendasPor = new Map<string, { quantidade: number; valor: number; produtos: number; metaVendas: number }>()
  if (temExtrafix && colaboradores.length > 0) {
    const [{ data: itens }, { data: regs }] = await Promise.all([
      tf.from('plano_vendas_itens').select('*').eq('empresa_id', empresa.id),
      tf.from('plano_vendas_registros').select('colaborador_id, item_id, preco').eq('empresa_id', empresa.id).gte('data', `${anoMes}-01`).lte('data', `${anoMes}-31`),
    ])
    const itemPor = new Map(((itens ?? []) as ItemPlano[]).map((i) => [i.id, i]))
    const metaPor = new Map<string, number>()
    for (const i of (itens ?? []) as (ItemPlano & { tipo?: string; meta_mes?: number | null })[]) {
      if (i.tipo === 'mes' && Number(i.meta_mes) > 0) metaPor.set('total', (metaPor.get('total') ?? 0) + Number(i.meta_mes))
    }
    for (const r of (regs ?? []) as { colaborador_id: string; item_id: string; preco: number | string | null }[]) {
      const item = itemPor.get(r.item_id)
      const v = vendasPor.get(r.colaborador_id) ?? { quantidade: 0, valor: 0, produtos: 0, metaVendas: metaPor.get('total') ?? 0 }
      v.quantidade++
      v.valor += Number(r.preco) > 0 ? Number(r.preco) : item ? cheioDe(item) : 0
      if (item && naturezaDe(item) === 'produto') v.produtos++
      vendasPor.set(r.colaborador_id, v)
    }
  }

  const nomeColab = new Map(colaboradores.map((c) => [c.id, c.nome]))
  const linhas: LinhaPlacar[] = base.map((x) => {
    const c = casados.get(x.barbeiroId)
    const cid = c?.colaboradorId ?? null
    const tarefas = cid && temTarefix ? (tarefasPor.get(cid) ?? null) : null
    const v = cid && temExtrafix ? vendasPor.get(cid) : undefined
    const vendas = cid && temExtrafix ? { quantidade: v?.quantidade ?? 0, valor: Math.round((v?.valor ?? 0) * 100) / 100, produtos: v?.produtos ?? 0 } : null
    const partes: number[] = []
    if (x.meta.pct > 0 || p.equipe.find((b) => b.id === x.barbeiroId)?.situacao.temMeta) partes.push(Math.min(100, x.meta.pct))
    if (tarefas) partes.push(Math.min(100, tarefas.pct))
    if (vendas && v && v.metaVendas > 0) partes.push(Math.min(100, Math.round((v.quantidade / v.metaVendas) * 100)))
    return {
      ...x,
      colaborador: cid ? { id: cid, nome: nomeColab.get(cid) ?? '', automatico: c?.automatico ?? true } : null,
      tarefas,
      vendas,
      nota: partes.length ? Math.round(partes.reduce((s, n) => s + n, 0) / partes.length) : null,
    }
  })
  linhas.sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || a.nome.localeCompare(b.nome, 'pt-BR'))
  return {
    empresa: { id: empresa.id, nome: String(emp.nome ?? ''), temTarefix, temExtrafix },
    colaboradores,
    linhas,
    anoMes,
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// REDE (VÁRIAS UNIDADES)
// ═══════════════════════════════════════════════════════════════════════════

export interface UnidadeRede {
  id: string
  nome: string
  atual: boolean
  painel: PainelDono | null
}

/** As unidades do dono de verdade desta barbearia (o admin 2 não tem unidades próprias). */
export async function carregarRede(db: Db, barbeariaId: string): Promise<UnidadeRede[]> {
  const donos = await donosReais(db, barbeariaId)
  const ids = new Set<string>([barbeariaId])
  if (donos.length > 0) {
    const [{ data: linhas }, { data: abertas }] = await Promise.all([
      db.from('barbearia_unidades').select('barbearia_id').in('usuario_id', donos),
      db.from('usuarios').select('barbearia_id').in('id', donos),
    ])
    for (const l of (linhas ?? []) as { barbearia_id: string }[]) ids.add(l.barbearia_id)
    for (const l of (abertas ?? []) as { barbearia_id: string | null }[]) if (l.barbearia_id) ids.add(l.barbearia_id)
  }
  const lista = Array.from(ids).slice(0, 20)
  const unidades = await Promise.all(lista.map(async (id) => {
    const b = await lerBarbeariaPorId(db, id)
    if (!b) return null
    let painel: PainelDono | null = null
    try {
      painel = await carregarPainelDaBarbearia(db, b)
    } catch (e) {
      console.error('[bm2] rede: painel da unidade', id, e)
    }
    return { id, nome: b.nome, atual: id === barbeariaId, painel }
  }))
  return (unidades.filter(Boolean) as UnidadeRede[]).sort((a, b) => Number(b.atual) - Number(a.atual) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

// ═══════════════════════════════════════════════════════════════════════════
// INDIQUE E GANHE
// ═══════════════════════════════════════════════════════════════════════════

/** Para onde o link de indicação leva (a página de venda do BarberMeta). */
export const DESTINO_INDICACAO = '/'
export const PREMIO_INDICACAO = '1 ano a mais de BarberMeta'

export interface Indicacao {
  codigo: string
  cliques: number
  compras: { id: string; nome: string; quando: string; premiada: boolean }[]
}

function codigoAleatorio(): string {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < 6; i++) s += letras[Math.floor(Math.random() * letras.length)]
  return `ind-${s}`
}

/** Lê o link da barbearia; com `criar`, cria (aqui e na aba Links do Demôi Fire). */
export async function lerIndicacao(db: Db, barbeariaId: string, nomeBarbearia: string, criar: boolean): Promise<Indicacao | null> {
  const tf = createTarefixAdmin()
  let { data: ind } = await db.from('bm2_indicacoes').select('codigo').eq('barbearia_id', barbeariaId).maybeSingle()
  if (!ind && criar) {
    for (let tentativa = 0; tentativa < 4 && !ind; tentativa++) {
      const codigo = codigoAleatorio()
      const { error: e1 } = await tf.from('links').insert({ codigo, nome: `Indicação: ${nomeBarbearia}`.slice(0, 80), destino: DESTINO_INDICACAO, canal: 'indicacao' })
      if (e1) continue
      const { error: e2 } = await db.from('bm2_indicacoes').insert({ barbearia_id: barbeariaId, codigo })
      if (e2) {
        await tf.from('links').delete().eq('codigo', codigo)
        const { data: outra } = await db.from('bm2_indicacoes').select('codigo').eq('barbearia_id', barbeariaId).maybeSingle()
        ind = outra
        break
      }
      ind = { codigo }
    }
  }
  if (!ind) return null
  const codigo = String(ind.codigo)
  const { data: link } = await tf.from('links').select('id').eq('codigo', codigo).maybeSingle()
  const [{ count: cliques }, { data: vendas }, { data: externas }, { data: premiadas }] = await Promise.all([
    link ? tf.from('links_cliques').select('id', { count: 'exact', head: true }).eq('link_id', link.id) : Promise.resolve({ count: 0 }),
    tf.from('vendas').select('id, nome, pago_em, status, origem, link').or(`link.eq.${codigo},origem.eq.${codigo}`).not('pago_em', 'is', null).neq('simulado', true).limit(100),
    tf.from('vendas_externas').select('id, cliente, data, status, link').eq('link', codigo).limit(100),
    db.from('bm2_indicacoes_premios').select('venda_id').eq('barbearia_id', barbeariaId),
  ])
  const dadas = new Set(((premiadas ?? []) as { venda_id: string }[]).map((p) => p.venda_id))
  const compras = [
    ...((vendas ?? []) as { id: string; nome: string | null; pago_em: string }[]).map((v) => ({ id: `v:${v.id}`, nome: v.nome ?? 'Cliente', quando: String(v.pago_em) })),
    ...((externas ?? []) as { id: string; cliente: string | null; data: string | null; status: string | null }[])
      .filter((v) => v.status === 'pago')
      .map((v) => ({ id: `e:${v.id}`, nome: v.cliente || 'Cliente', quando: String(v.data ?? '') })),
  ].map((c) => ({ ...c, premiada: dadas.has(c.id) }))
    .sort((a, b) => b.quando.localeCompare(a.quando))
  return { codigo, cliques: cliques ?? 0, compras }
}

/** Mês corrente no fuso do app (YYYY-MM), para as telas que mostram o "mês". */
export function anoMesHoje(): string {
  return anoMesDe(hojeSP())
}
