/**
 * De onde vem o faturamento: assinatura, serviço avulso, serviço extra e
 * produto, por barbeiro e na casa.
 *
 * O quadro de resumo do relatório (Agenda Serviço e outros) traz, de cada
 * profissional, quanto entrou de serviços, produtos e assinaturas. As linhas
 * dos atendimentos dizem quais serviços são extras (pelo catálogo do Turbo de
 * Vendas): o resto dos serviços é avulso. Sem quadro, tudo sai das linhas.
 * Só faz a conta: não grava nada.
 */
import type { LinhaLida, TipoItem } from './arquivoReceita'
import { idDaEquipe } from './arquivoReceita'
import { normalizar, type TotalParte } from './arquivoPartes'
import { tipoPeloNome } from './raioX'
import { dataDaLinha } from './turbo'
import type { Visita } from './clientes'

export const PARTES = ['assinaturas', 'avulso', 'extras', 'produtos'] as const
export type Parte = (typeof PARTES)[number]
export type Partes = Record<Parte, number>

export const NOME_PARTE: Record<Parte, string> = {
  assinaturas: 'Assinatura',
  avulso: 'Serviço avulso',
  extras: 'Serviços extras',
  produtos: 'Produtos',
}

export interface PartesBarbeiro {
  barbeiro_id: string
  nome: string
  partes: Partes
  /** Atendimentos de cliente do clube e avulsos (pelas linhas; 0 sem linhas). */
  visitasClube: number
  visitasAvulsas: number
}

export interface DadosPartes {
  barbeiros: PartesBarbeiro[]
  /** Período do relatório (AAAA-MM-DD), pelas datas das linhas. */
  inicio: string | null
  fim: string | null
  /** A assinatura veio do quadro de resumo do relatório. */
  quadro: boolean
  /** Os extras foram separados (catálogo do Turbo). Sem isso, avulso = todos os serviços. */
  extras: boolean
}

const r2 = (v: number) => Math.round(v * 100) / 100
const zero = (): Partes => ({ assinaturas: 0, avulso: 0, extras: 0, produtos: 0 })

export const totalDe = (p: Partes) => r2(PARTES.reduce((s, k) => s + (p[k] || 0), 0))

export function somarPartes(lista: Partes[]): Partes {
  const out = zero()
  for (const p of lista) for (const k of PARTES) out[k] = r2(out[k] + (p[k] || 0))
  return out
}

/** % de cada parte, inteiros que somam 100 (maior resto). Tudo 0 se não entrou nada. */
export function porcentagens(p: Partes): Partes {
  const total = totalDe(p)
  const out = zero()
  if (!(total > 0)) return out
  const brutos = PARTES.map((k) => ({ k, v: (Math.max(0, p[k]) / total) * 100 }))
  let resto = 100
  for (const b of brutos) { out[b.k] = Math.floor(b.v); resto -= out[b.k] }
  brutos.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)))
  for (let i = 0; i < brutos.length && resto > 0; i++) {
    if (brutos[i].v <= 0) continue
    out[brutos[i].k] += 1
    resto -= 1
  }
  return out
}

const ehClube = (item: string) => /\b(clube|assinatura|assinante|plano)\b/i.test(item)

/** O tipo da linha: o que o relatório diz; o nome (pomada, assinatura...) vale mais que "serviço". */
function tipoDaLinha(l: LinhaLida, tipos: Map<string, TipoItem>): TipoItem {
  const base = l.tipo ?? tipos.get(normalizar(l.item)) ?? null
  const peloNome = tipoPeloNome(l.item)
  if ((base === 'servico' || base === null) && peloNome !== 'servico') return peloNome
  return base ?? 'servico'
}

/**
 * As visitas já guardadas (do último relatório com as linhas de atendimento)
 * viram linhas de novo. Serve para o arquivo que só traz o quadro de resumo:
 * o quadro dá serviços, produtos e assinaturas, mas não diz quanto dos
 * serviços é extra nem quantas visitas foram do clube. Sem isso, os extras
 * do mês zeravam.
 */
export function linhasDasVisitas(visitas: Visita[], equipe: { id: string; nome: string }[]): LinhaLida[] {
  const nomes = new Map(equipe.map((e) => [e.id, e.nome]))
  const out: LinhaLida[] = []
  for (const v of visitas) {
    const prof = v.barbeiro_id ? nomes.get(v.barbeiro_id) : undefined
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.data)
    if (!prof || !m) continue
    const base = { prof, data: `${m[3]}/${m[2]}/${m[1]}`, comissao: null, visita: `${v.hora}|${v.chave}`, clube: v.assinatura }
    if (!v.servicos.length && !v.produtos.length) {
      if (v.assinatura) out.push({ ...base, item: '', tipo: null, valor: 0 })
      continue
    }
    for (const s of v.servicos) out.push({ ...base, item: s.n, tipo: 'servico', valor: Number(s.v) || 0 })
    for (const p of v.produtos) out.push({ ...base, item: p.n, tipo: 'produto', valor: Number(p.v) || 0 })
  }
  return out
}

export function partesDoRelatorio(opts: {
  linhas: LinhaLida[]
  tipos: Map<string, TipoItem>
  equipe: { id: string; nome: string }[]
  hojeIso: string
  /** Totais do quadro de resumo (fonte 'resumo'), quando o relatório tem. */
  quadro?: TotalParte[] | null
  /** O serviço é extra? (catálogo do Turbo). null = não separa os extras. */
  ehExtra?: ((item: string) => boolean) | null
}): DadosPartes | null {
  const { linhas, tipos, equipe, hojeIso, ehExtra } = opts
  const nomes = new Map(equipe.map((e) => [e.id, e.nome]))
  const pelasLinhas = new Map<string, Partes>()
  const visitas = new Map<string, Map<string, { clube: boolean; valor: number; servicos: number; produtos: number }>>()
  let inicio: string | null = null
  let fim: string | null = null

  for (const l of linhas) {
    // Linha sem o nome do serviço só conta se marca a visita do clube ("assinatura" no lugar do preço).
    if (!l.prof || !(l.valor >= 0) || (!l.item && !l.clube)) continue
    const tipo = tipoDaLinha(l, tipos)
    if (tipo === 'ignorar') continue
    const id = idDaEquipe(l.prof, equipe)
    if (!id) continue
    const data = dataDaLinha(l.data, hojeIso)
    if (data && data <= hojeIso) {
      if (!inicio || data < inicio) inicio = data
      if (!fim || data > fim) fim = data
    }
    const p = pelasLinhas.get(id) ?? zero()
    if (tipo === 'produto') p.produtos = r2(p.produtos + l.valor)
    else if (tipo === 'assinatura') p.assinaturas = r2(p.assinaturas + l.valor)
    else if (ehExtra?.(l.item)) p.extras = r2(p.extras + l.valor)
    else p.avulso = r2(p.avulso + l.valor)
    pelasLinhas.set(id, p)

    // Atendimentos: as linhas do mesmo cliente, dia e hora são uma visita.
    if (l.visita && data) {
      const doBarbeiro = visitas.get(id) ?? new Map()
      const k = `${data}|${l.visita}`
      const v = doBarbeiro.get(k) ?? { clube: false, valor: 0, servicos: 0, produtos: 0 }
      if (tipo === 'assinatura' || l.clube || (l.valor === 0 && ehClube(l.item))) v.clube = true
      v.valor += l.valor
      if (tipo === 'produto') v.produtos += 1
      else v.servicos += 1
      doBarbeiro.set(k, v)
      visitas.set(id, doBarbeiro)
    }
  }

  // Quadro de resumo: assinatura, serviços e produtos de cada um (vale mais que as linhas).
  const doQuadro = new Map<string, TotalParte>()
  // Quadro com a coluna de assinaturas: o que faltar de alguém sai do bruto.
  const quadroComAssinatura = (opts.quadro ?? []).some((t) => t.barbeiro_id && t.assinaturas != null)
  for (const t of opts.quadro ?? []) {
    if (!t.barbeiro_id) continue
    const bruto = t.bruto ?? t.faturamento
    if (t.servicos == null && t.produtos == null && t.assinaturas == null && !(quadroComAssinatura && bruto != null)) continue
    doQuadro.set(t.barbeiro_id, t)
    if (!nomes.has(t.barbeiro_id)) nomes.set(t.barbeiro_id, t.nome)
  }

  const ids = Array.from(new Set([...Array.from(pelasLinhas.keys()), ...Array.from(doQuadro.keys())]))
  const barbeiros: PartesBarbeiro[] = []
  for (const id of ids) {
    const l = pelasLinhas.get(id) ?? zero()
    const q = doQuadro.get(id)
    let partes: Partes
    if (q) {
      const servicos = q.servicos != null ? Math.max(0, Number(q.servicos)) : l.avulso + l.extras
      const extras = ehExtra ? Math.min(l.extras, servicos) : 0
      const produtos = q.produtos != null ? Math.max(0, Number(q.produtos)) : l.produtos
      const bruto = q.bruto ?? q.faturamento
      const assinaturas = q.assinaturas != null
        ? Math.max(0, Number(q.assinaturas))
        : quadroComAssinatura && bruto != null ? Math.max(0, Number(bruto) - servicos - produtos) : l.assinaturas
      partes = {
        assinaturas: r2(assinaturas),
        avulso: r2(Math.max(0, servicos - extras)),
        extras: r2(extras),
        produtos: r2(produtos),
      }
    } else {
      partes = l
    }
    let visitasClube = 0
    let visitasAvulsas = 0
    for (const v of Array.from(visitas.get(id)?.values() ?? [])) {
      // Visita só com serviço sem valor: o relatório escreve "assinatura" no lugar do preço.
      const clube = v.clube || (v.valor === 0 && v.servicos > 0 && v.produtos === 0)
      if (clube) visitasClube += 1
      else if (v.servicos > 0) visitasAvulsas += 1
    }
    if (totalDe(partes) <= 0 && visitasClube + visitasAvulsas === 0) continue
    barbeiros.push({ barbeiro_id: id, nome: nomes.get(id) ?? '', partes, visitasClube, visitasAvulsas })
  }
  if (barbeiros.length === 0) return null
  barbeiros.sort((a, b) => totalDe(b.partes) - totalDe(a.partes))
  return {
    barbeiros,
    inicio,
    fim,
    quadro: Array.from(doQuadro.values()).some((q) => q.assinaturas != null),
    extras: Boolean(ehExtra),
  }
}

/** A casa inteira (soma de todos). */
export function partesDaCasa(d: DadosPartes): { partes: Partes; visitasClube: number; visitasAvulsas: number } {
  return {
    partes: somarPartes(d.barbeiros.map((b) => b.partes)),
    visitasClube: d.barbeiros.reduce((s, b) => s + b.visitasClube, 0),
    visitasAvulsas: d.barbeiros.reduce((s, b) => s + b.visitasAvulsas, 0),
  }
}

/** Confere o que veio do banco (jsonb) antes de usar na tela. */
export function lerDadosPartes(v: unknown): DadosPartes | null {
  const d = v as Partial<DadosPartes> | null
  if (!d || !Array.isArray(d.barbeiros)) return null
  const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0)
  const barbeiros = d.barbeiros
    .filter((b) => b && typeof b.barbeiro_id === 'string')
    .map((b) => ({
      barbeiro_id: b.barbeiro_id,
      nome: String(b.nome ?? ''),
      partes: { assinaturas: num(b.partes?.assinaturas), avulso: num(b.partes?.avulso), extras: num(b.partes?.extras), produtos: num(b.partes?.produtos) },
      visitasClube: num(b.visitasClube),
      visitasAvulsas: num(b.visitasAvulsas),
    }))
  if (!barbeiros.length) return null
  return { barbeiros, inicio: d.inicio ?? null, fim: d.fim ?? null, quadro: !!d.quadro, extras: !!d.extras }
}
