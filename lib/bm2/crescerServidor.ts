/**
 * BARBERMETA 2.0 · gerente, parte de crescer, no servidor: lê o que as regras
 * de `crescer.ts` precisam e põe as mensagens na lista do dia.
 *
 *   - Calendário de campanhas: todo dia confere se há data forte de 15 a 21
 *     dias à frente (o marco não deixa repetir).
 *   - Conteúdo pronto: às segundas.
 *   - Carreira, decisões e comparação: nos 5 primeiros dias do ciclo, sobre
 *     o mês que fechou.
 */
import type { PainelDono } from './dono'
import type { MensagemGerente } from './gerente'
import {
  proximaDataForte, campanhaDaData, conteudoDaSemana, carreiraDoMes, decisoesDoMes, comparacaoDoMes,
  type BarbeiroCarreira, type LojaMes,
} from './crescer'
import { calcularNivel, carregarMesesPassados } from './conquistas'
import { valoresDoMes } from './fase3'
import { equipeDoMes, cicloAnterior, type Ciclo } from './gerenteServidor'
import { precoDoPlano, semanaIso } from './clientesServidor'
import { nomeDoMes } from './formato'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** Minutos de cada atendimento na conta da agenda (premissa escrita na mensagem). */
const MINUTOS_ATENDIMENTO = 40

function horasDoDia(abre: string | null | undefined, fecha: string | null | undefined): number {
  const h = (t: string | null | undefined) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? ''))
    return m ? Number(m[1]) + Number(m[2]) / 60 : null
  }
  const a = h(abre)
  const f = h(fecha)
  if (a === null || f === null || f <= a) return 9
  const horas = Math.round((f - a) * 2) / 2
  return Math.min(14, Math.max(4, horas))
}

// ── comparação: as lojas do mês (uma leitura por rodada) ──

const cacheLojas = new Map<string, { em: number; lojas: LojaMes[] }>()
const VALIDADE_CACHE = 15 * 60_000

export async function lojasDoMes(admin: Admin, c: Ciclo): Promise<LojaMes[]> {
  const chave = `${c.ano}-${c.mes}`
  const guardado = cacheLojas.get(chave)
  if (guardado && Date.now() - guardado.em < VALIDADE_CACHE) return guardado.lojas
  const por = new Map<string, LojaMes>()
  const PAGINA = 1000
  for (let de = 0; de < 50_000; de += PAGINA) {
    const { data, error } = await admin.from('lancamentos')
      .select('barbearia_id, valor_faturamento, numero_atendimentos')
      .eq('mes', c.mes).eq('ano', c.ano)
      .order('id', { ascending: true })
      .range(de, de + PAGINA - 1)
    if (error) throw error
    const linhas = (data ?? []) as { barbearia_id: string; valor_faturamento: number | string | null; numero_atendimentos: number | null }[]
    for (const l of linhas) {
      const fat = Number(l.valor_faturamento) || 0
      const at = Number(l.numero_atendimentos) || 0
      if (fat <= 0) continue
      const loja = por.get(l.barbearia_id) ?? { id: l.barbearia_id, barbeiros: 0, faturamento: 0, atendimentos: 0 }
      loja.barbeiros += 1
      loja.faturamento += fat
      loja.atendimentos += at
      por.set(l.barbearia_id, loja)
    }
    if (linhas.length < PAGINA) break
  }
  const lojas = Array.from(por.values())
  cacheLojas.set(chave, { em: Date.now(), lojas })
  return lojas
}

// ── as quatro partes ──

async function campanha(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const prox = proximaDataForte(p.calendario.hojeIso)
  if (!prox) return
  const ano = Number(prox.d.data.slice(0, 4)) - 1
  const mes = Number(prox.d.data.slice(5, 7))
  const vizinhos: Ciclo[] = [mes === 1 ? { mes: 12, ano: ano - 1 } : { mes: mes - 1, ano }, mes === 12 ? { mes: 1, ano: ano + 1 } : { mes: mes + 1, ano }]
  const [alvo, ...outros] = await Promise.all([{ mes, ano }, ...vizinhos].map((c) => valoresDoMes(admin, p.barbearia.id, c.mes, c.ano).catch(() => null)))
  const base = outros.map((v) => v?.casa ?? 0).filter((v) => v > 0)
  msgs.push(campanhaDaData({
    d: prox.d,
    dias: prox.dias,
    barbearia: p.barbearia.nome,
    anoPassado: alvo && alvo.casa > 0 && base.length
      ? { mesNome: nomeDoMes(mes), valor: alvo.casa, media: base.reduce((s, v) => s + v, 0) / base.length }
      : null,
  }))
}

async function conteudo(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const lider = p.calendario.trabalho.feitos >= 3
    ? [...p.equipe].filter((b) => b.valor > 0 && b.ritmo.esperado > 0).sort((a, b) => b.ritmo.razao - a.ritmo.razao)[0]
    : undefined
  msgs.push(conteudoDaSemana({
    barbearia: p.barbearia.nome,
    semana: semanaIso(p.calendario.hojeIso),
    mesNome: nomeDoMes(p.ciclo.mes),
    atendimentos: p.casa.atendimentos,
    destaque: lider && lider.ritmo.razao >= 1 ? lider.nome : null,
    precoClube: await precoDoPlano(admin, p.barbearia.id).catch(() => null),
  }))
}

async function carreira(admin: Admin, p: PainelDono, ant: Ciclo, msgs: MensagemGerente[]): Promise<void> {
  const [passados, equipe] = await Promise.all([
    carregarMesesPassados(admin, p.barbearia.id, p.ciclo.mes, p.ciclo.ano, 7),
    equipeDoMes(admin, p.barbearia.id, ant),
  ])
  const doMes = new Map(equipe.map((b) => [b.id, b]))
  const lista: BarbeiroCarreira[] = p.equipe.map((b) => {
    const h = passados.get(b.id) ?? []
    const m = doMes.get(b.id)
    return {
      id: b.id,
      nome: b.nome,
      agora: calcularNivel(h),
      antes: calcularNivel(h.slice(0, -1)),
      ticket: m && m.faturamento > 0 && m.atendimentos > 0 ? m.faturamento / m.atendimentos : null,
      atendimentos: m?.atendimentos ?? 0,
    }
  })
  msgs.push(...carreiraDoMes({ mes: ant.mes, ano: ant.ano, mesNome: nomeDoMes(ant.mes), equipe: lista }))
}

async function decisoes(admin: Admin, p: PainelDono, ant: Ciclo, msgs: MensagemGerente[]): Promise<void> {
  const ant2 = cicloAnterior(ant)
  const ant3 = cicloAnterior(ant2)
  const [equipe, { data: b }, v2, v3] = await Promise.all([
    equipeDoMes(admin, p.barbearia.id, ant),
    admin.from('barbearias').select('horario_abertura, horario_fechamento').eq('id', p.barbearia.id).maybeSingle(),
    valoresDoMes(admin, p.barbearia.id, ant2.mes, ant2.ano).catch(() => null),
    valoresDoMes(admin, p.barbearia.id, ant3.mes, ant3.ano).catch(() => null),
  ])
  const comAtendimento = equipe.filter((x) => x.atendimentos > 0)
  const fat = comAtendimento.reduce((s, x) => s + x.faturamento, 0)
  const atend = comAtendimento.reduce((s, x) => s + x.atendimentos, 0)
  const antes = [v2?.faturamento ?? 0, v3?.faturamento ?? 0].filter((v) => v > 0)
  const mediaAntes = antes.length ? antes.reduce((s, v) => s + v, 0) / antes.length : 0
  const m = decisoesDoMes({
    mes: ant.mes,
    ano: ant.ano,
    mesNome: nomeDoMes(ant.mes),
    faturamento: fat,
    atendimentos: atend,
    barbeiros: comAtendimento.length,
    diasTrabalho: p.calendario.trabalho.total,
    horasDia: horasDoDia(b?.horario_abertura, b?.horario_fechamento),
    minutosAtendimento: MINUTOS_ATENDIMENTO,
    crescimento: mediaAntes > 0 && fat > 0 ? ((fat / mediaAntes) - 1) * 100 : null,
  })
  if (m) msgs.push(m)
}

async function comparacao(admin: Admin, p: PainelDono, ant: Ciclo, msgs: MensagemGerente[]): Promise<void> {
  const lojas = await lojasDoMes(admin, ant)
  const casa = lojas.find((l) => l.id === p.barbearia.id)
  if (!casa) return
  const m = comparacaoDoMes({ mes: ant.mes, ano: ant.ano, mesNome: nomeDoMes(ant.mes), casa, lojas })
  if (m) msgs.push(m)
}

export async function acrescentarCrescer(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const i = p.calendario.indiceHoje
  if (i < 0) return
  const partes: Promise<void>[] = [campanha(admin, p, msgs)]
  if (new Date(`${p.calendario.hojeIso}T12:00:00Z`).getUTCDay() === 1) partes.push(conteudo(admin, p, msgs))
  if (i <= 4) {
    const ant = cicloAnterior({ mes: p.ciclo.mes, ano: p.ciclo.ano })
    partes.push(carreira(admin, p, ant, msgs), decisoes(admin, p, ant, msgs), comparacao(admin, p, ant, msgs))
  }
  const r = await Promise.allSettled(partes)
  for (const x of r) if (x.status === 'rejected') console.error('[bm2] crescer:', x.reason)
}
