/**
 * BARBERMETA 2.0 · o gerente no servidor: lê o que as regras precisam,
 * grava as mensagens em `bm2_mensagens` e manda o aviso no celular.
 *
 * Sempre com o cliente de serviço: quem chama já conferiu o acesso (o login
 * do dono, o link do barbeiro ou o segredo do agendador).
 */
import { configPush, type ConfigPush } from '@/lib/push/config'
import type { Inscricao } from '@/lib/push/enviar'
import { lerBarbeariaPorId, carregarPainelDaBarbearia, type PainelDono } from './dono'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'
import {
  mensagensDoDia, visibilidadeDe, janelaDoPlano, planoDoMes,
  type EntradaGerente, type MensagemGerente, type ItemCampanha, type Bloco, type AcaoMensagem, type PremiosFaixa,
} from './gerente'
import { montarSugestoesMetas, proximoCiclo } from './sugestaoMetas'
import { valoresDoMes } from './fase3'
import { dinheiroNaMesa, diaDoLucro, blocoContas, previsaoDeQueda, janelaDaQueda, type ContasDoMes, type BarbeiroMesa } from './dinheiro'
import { apareceNoMes, valorNoMes, type Conta } from '@/lib/financeiro/parcelas'
import { acrescentarClientes } from './clientesServidor'
import { acrescentarCrescer } from './crescerServidor'
import { acrescentarVender } from './venderServidor'
import { nomeDoMes } from './formato'
import type { NomeFaixa } from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

export interface MensagemSalva {
  id: string
  barbeiro_id: string | null
  tipo: string
  marco: string
  titulo: string
  corpo: string
  blocos: Bloco[]
  acoes: AcaoMensagem[]
  dados: Record<string, unknown> | null
  criada_em: string
  lida_em: string | null
  resolvida_em: string | null
  resultado: string | null
}

const COLUNAS = 'id, barbeiro_id, tipo, marco, titulo, corpo, blocos, acoes, dados, criada_em, lida_em, resolvida_em, resultado'

/** Tudo o que as regras precisam além do painel. */
export async function montarEntrada(admin: Admin, p: PainelDono): Promise<EntradaGerente> {
  const id = p.barbearia.id
  const { mes, ano } = p.ciclo
  const [{ data: barb }, { data: meta }, { data: camp }] = await Promise.all([
    admin.from('barbearias').select('visibilidade_ranking').eq('id', id).maybeSingle(),
    admin.from('metas').select('id').eq('barbearia_id', id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    admin.from('campanha').select('id, ativo').eq('barbearia_id', id).eq('mes', mes).eq('ano', ano).maybeSingle(),
  ])
  const premios = new Map<string, Partial<Record<NomeFaixa, string | null>>>()
  if (meta?.id) {
    const { data: ind } = await admin.from('metas_individuais')
      .select('barbeiro_id, bronze_premio, prata_premio, ouro_premio').eq('meta_id', meta.id)
    for (const r of (ind ?? []) as { barbeiro_id: string; bronze_premio: string | null; prata_premio: string | null; ouro_premio: string | null }[]) {
      premios.set(r.barbeiro_id, { bronze: limpar(r.bronze_premio), prata: limpar(r.prata_premio), ouro: limpar(r.ouro_premio) })
    }
  }
  let itensCampanha: ItemCampanha[] = []
  if (camp?.id && camp.ativo !== false) {
    const { data: serv } = await admin.from('campanha_servicos')
      .select('nome, pontos, conta_como_assinatura, eh_servico_feedback').eq('campanha_id', camp.id)
    itensCampanha = ((serv ?? []) as { nome: string; pontos: number; conta_como_assinatura: boolean | null; eh_servico_feedback: boolean | null }[])
      .filter((s) => !s.conta_como_assinatura && !s.eh_servico_feedback && Number(s.pontos) > 0 && s.nome?.trim())
      .sort((a, b) => Number(b.pontos) - Number(a.pontos))
      .slice(0, 6)
      .map((s) => ({ nome: s.nome.trim(), pontos: Number(s.pontos) }))
  }
  return {
    p,
    visibilidade: visibilidadeDe(barb?.visibilidade_ranking),
    premios,
    itensCampanha,
    diaSemana: new Date(`${p.calendario.hojeIso}T12:00:00`).getDay(),
  }
}

function limpar(s: string | null | undefined): string | null {
  const t = (s ?? '').trim()
  return t ? t.slice(0, 60) : null
}

/** Grava as mensagens; devolve só as que entraram agora (o marco repetido fica de fora). */
export async function gravarMensagens(admin: Admin, barbeariaId: string, msgs: MensagemGerente[]): Promise<MensagemSalva[]> {
  if (msgs.length === 0) return []
  const linhas = msgs.map((m) => ({
    barbearia_id: barbeariaId,
    barbeiro_id: m.para === 'dono' ? null : m.para,
    tipo: m.tipo,
    marco: m.marco,
    titulo: m.titulo.slice(0, 160),
    corpo: m.corpo.slice(0, 400),
    blocos: m.blocos,
    acoes: m.acoes,
    dados: m.dados ?? null,
  }))
  const { data, error } = await admin.from('bm2_mensagens')
    .upsert(linhas, { onConflict: 'barbearia_id,destino,marco', ignoreDuplicates: true })
    .select(COLUNAS)
  if (error) throw error
  return (data ?? []) as MensagemSalva[]
}

/**
 * Gera as mensagens de hoje de uma barbearia, grava e (com `push`) avisa no
 * celular. Rodar de novo no mesmo dia não duplica nada.
 */
export async function rodarGerente(admin: Admin, barbeariaId: string, opts: { push: boolean; painel?: PainelDono; cfg?: ConfigPush | null; aparelhos?: Map<string, Inscricao[]> } = { push: false }): Promise<{ novas: number; avisos: number }> {
  let p = opts.painel
  if (!p) {
    const b = await lerBarbeariaPorId(admin, barbeariaId)
    if (!b) return { novas: 0, avisos: 0 }
    p = await carregarPainelDaBarbearia(admin, b)
  }
  const entrada = await montarEntrada(admin, p)
  const msgs = mensagensDoDia(entrada)
  try {
    const plano = await montarPlano(admin, p)
    if (plano) msgs.push(plano)
  } catch (e) {
    console.error('[bm2] plano do mês:', e)
  }
  try {
    await acrescentarDinheiro(admin, p, msgs)
  } catch (e) {
    console.error('[bm2] dinheiro:', e)
  }
  try {
    await acrescentarClientes(admin, p, msgs)
  } catch (e) {
    console.error('[bm2] clientes:', e)
  }
  try {
    await acrescentarCrescer(admin, p, msgs)
  } catch (e) {
    console.error('[bm2] crescer:', e)
  }
  try {
    await acrescentarVender(admin, p, msgs)
  } catch (e) {
    console.error('[bm2] vender:', e)
  }
  const novas = await gravarMensagens(admin, barbeariaId, msgs)
  if (!opts.push || novas.length === 0) return { novas: novas.length, avisos: 0 }

  const cfg = opts.cfg ?? (await configPush(admin))
  if (!cfg) return { novas: novas.length, avisos: 0 }
  const aparelhos = opts.aparelhos ?? (await aparelhosBm2(admin, barbeariaId))
  const donos = Array.from(aparelhos.keys()).filter((k) => k.startsWith('dono:'))
  const codigoDe = new Map(p.equipe.map((b) => [b.id, b.codigo]))
  let avisos = 0
  for (const m of novas) {
    const destinos = m.barbeiro_id ? [`barbeiro:${m.barbeiro_id}`] : donos
    const url = m.barbeiro_id ? `/b2/${encodeURIComponent(codigoDe.get(m.barbeiro_id) ?? '')}/mensagens` : '/v2/gerente'
    for (const destino of destinos) {
      const lista = aparelhos.get(destino) ?? []
      if (lista.length === 0) continue
      const ok = await enviarUmaVez({
        admin, cfg, barbeariaId, destino, tipo: `bm2-g-${m.tipo}`, marco: `g:${m.marco}`, aparelhos: lista,
        mensagem: { titulo: m.titulo, corpo: m.corpo, url, tag: `bm2-g-${m.tipo}` },
      })
      if (ok) avisos++
    }
  }
  return { novas: novas.length, avisos }
}

/** As mensagens do dono (mais novas por último), dos últimos `dias`. */
export async function lerFeed(admin: Admin, barbeariaId: string, destino: 'dono' | string, dias = 30, limite = 80): Promise<MensagemSalva[]> {
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString()
  const { data } = await admin.from('bm2_mensagens').select(COLUNAS)
    .eq('barbearia_id', barbeariaId).eq('destino', destino).gte('criada_em', desde)
    .order('criada_em', { ascending: false }).limit(limite)
  return ((data ?? []) as MensagemSalva[]).reverse()
}

export async function naoLidas(admin: Admin, barbeariaId: string, destino: 'dono' | string): Promise<number> {
  const { count } = await admin.from('bm2_mensagens').select('id', { count: 'exact', head: true })
    .eq('barbearia_id', barbeariaId).eq('destino', destino).is('lida_em', null)
  return count ?? 0
}

export async function marcarLidas(admin: Admin, barbeariaId: string, destino: 'dono' | string): Promise<void> {
  await admin.from('bm2_mensagens').update({ lida_em: new Date().toISOString() })
    .eq('barbearia_id', barbeariaId).eq('destino', destino).is('lida_em', null)
}

// ═══════════════════════════════════════════════════════════════════════════
// PLANO DO MÊS
// ═══════════════════════════════════════════════════════════════════════════

export type Ciclo = { mes: number; ano: number }
const antesDe = (a: Ciclo, b: Ciclo) => a.ano < b.ano || (a.ano === b.ano && a.mes < b.mes)

/** A meta mais recente antes do alvo (para copiar os prêmios). */
async function metaDeReferencia(admin: Admin, barbeariaId: string, alvo: Ciclo) {
  const { data } = await admin.from('metas')
    .select('id, mes, ano, meta_coletiva, meta_coletiva_bronze, premio_coletivo, premio_coletivo_bronze, premio_coletivo_prata')
    .eq('barbearia_id', barbeariaId).order('ano', { ascending: false }).order('mes', { ascending: false }).limit(24)
  const lista = (data ?? []) as { id: string; mes: number; ano: number; meta_coletiva: number | null; meta_coletiva_bronze: number | null; premio_coletivo: string | null; premio_coletivo_bronze: string | null; premio_coletivo_prata: string | null }[]
  return { doAlvo: lista.find((m) => m.mes === alvo.mes && m.ano === alvo.ano) ?? null, antes: lista.find((m) => antesDe(m, alvo)) ?? null }
}

/** A campanha mais recente antes do alvo e se o alvo já tem a sua. */
async function campanhaDeReferencia(admin: Admin, barbeariaId: string, alvo: Ciclo) {
  const { data } = await admin.from('campanha').select('id, mes, ano, ativo')
    .eq('barbearia_id', barbeariaId).order('ano', { ascending: false }).order('mes', { ascending: false }).limit(24)
  const lista = (data ?? []) as { id: string; mes: number; ano: number; ativo: boolean | null }[]
  return { doAlvo: lista.find((c) => c.mes === alvo.mes && c.ano === alvo.ano) ?? null, antes: lista.find((c) => antesDe(c, alvo) && c.ativo !== false) ?? null }
}

/**
 * O plano do mês (só quando cabe: fim do ciclo sem meta para o próximo, ou
 * começo do ciclo ainda sem meta). Metas sugeridas pela média dos últimos
 * meses; prêmios e campanha continuam os que já valiam.
 */
/** O ciclo já tem meta (da casa ou de algum barbeiro)? */
async function temMetaNoCiclo(admin: Admin, barbeariaId: string, meta: { id: string; meta_coletiva: number | null; meta_coletiva_bronze: number | null } | null): Promise<boolean> {
  if (!meta) return false
  if (Number(meta.meta_coletiva_bronze) > 0 || Number(meta.meta_coletiva) > 0) return true
  const { count } = await admin.from('metas_individuais').select('id', { count: 'exact', head: true })
    .eq('meta_id', meta.id).gt('bronze_comm', 0)
  void barbeariaId
  return (count ?? 0) > 0
}

export async function montarPlano(admin: Admin, p: PainelDono, opts: { forcar?: boolean } = {}): Promise<MensagemGerente | null> {
  const id = p.barbearia.id
  let janela = janelaDoPlano(p)
  if (opts.forcar) {
    // Pedido pelo dono (primeiro acesso): o mês atual se ainda está sem meta, senão o próximo.
    const atual = await metaDeReferencia(admin, id, { mes: p.ciclo.mes, ano: p.ciclo.ano })
    janela = (await temMetaNoCiclo(admin, id, atual.doAlvo)) ? 'proximo' : 'atual'
  }
  if (!janela) return null
  const alvo = janela === 'proximo' ? proximoCiclo(p.ciclo.mes, p.ciclo.ano) : { mes: p.ciclo.mes, ano: p.ciclo.ano }
  const [metas, camps] = await Promise.all([metaDeReferencia(admin, id, alvo), campanhaDeReferencia(admin, id, alvo)])

  // O alvo já tem meta (da casa ou de alguém): nada a sugerir.
  if (await temMetaNoCiclo(admin, id, metas.doAlvo)) return null

  const [sug] = await montarSugestoesMetas(p, id, [alvo])
  if (!sug) return null

  const premios = new Map<string, PremiosFaixa>()
  let premiosCasa: PremiosFaixa | null = null
  if (metas.antes) {
    premiosCasa = { bronze: limpar(metas.antes.premio_coletivo_bronze) ?? '', prata: limpar(metas.antes.premio_coletivo_prata) ?? '', ouro: limpar(metas.antes.premio_coletivo) ?? '' }
    const { data: ind } = await admin.from('metas_individuais')
      .select('barbeiro_id, bronze_premio, prata_premio, ouro_premio').eq('meta_id', metas.antes.id)
    for (const r of (ind ?? []) as { barbeiro_id: string; bronze_premio: string | null; prata_premio: string | null; ouro_premio: string | null }[]) {
      premios.set(r.barbeiro_id, { bronze: limpar(r.bronze_premio) ?? '', prata: limpar(r.prata_premio) ?? '', ouro: limpar(r.ouro_premio) ?? '' })
    }
  }

  let campanha: { id: string; itens: ItemCampanha[]; premios: number[] } | null = null
  if (!camps.doAlvo && camps.antes) {
    const [{ data: serv }, { data: prem }] = await Promise.all([
      admin.from('campanha_servicos').select('nome, pontos').eq('campanha_id', camps.antes.id),
      admin.from('campanha_premios').select('posicao, valor').eq('campanha_id', camps.antes.id).order('posicao'),
    ])
    campanha = {
      id: camps.antes.id,
      itens: ((serv ?? []) as { nome: string; pontos: number }[])
        .filter((s) => s.nome?.trim() && Number(s.pontos) > 0)
        .sort((a, b) => Number(b.pontos) - Number(a.pontos))
        .map((s) => ({ nome: s.nome.trim(), pontos: Number(s.pontos) })),
      premios: ((prem ?? []) as { valor: number }[]).map((x) => Number(x.valor) || 0).filter((v) => v > 0),
    }
  }

  return planoDoMes({
    alvo,
    mesAtual: janela === 'atual',
    nomeMes: nomeDoMes(alvo.mes),
    rotuloBase: p.modo.rotuloBase,
    casa: sug.casa ? { bronze: sug.casa.bronze, prata: sug.casa.prata, ouro: sug.casa.ouro } : null,
    equipe: sug.equipe.map((x) => ({ id: x.id, nome: x.nome, faixas: x.s ? { bronze: x.s.bronze, prata: x.s.prata, ouro: x.s.ouro } : null, base: x.s?.base ?? null })),
    premiosCasa,
    premios,
    campanha,
    campanhaJaExiste: !!camps.doAlvo,
  })
}

/**
 * Copia a campanha de pontos (itens e prêmios) para outro ciclo, se ele ainda
 * não tem a sua. Devolve true quando copiou.
 */
export async function copiarCampanha(admin: Admin, barbeariaId: string, origemId: string, alvo: Ciclo): Promise<boolean> {
  const { data: jaTem } = await admin.from('campanha').select('id').eq('barbearia_id', barbeariaId).eq('mes', alvo.mes).eq('ano', alvo.ano).maybeSingle()
  if (jaTem) return false
  const { data: orig } = await admin.from('campanha').select('*').eq('id', origemId).eq('barbearia_id', barbeariaId).maybeSingle()
  if (!orig) return false
  const { id: _id, created_at: _c, updated_at: _u, ...resto } = orig as Record<string, unknown>
  void _id; void _c; void _u
  const { data: nova, error } = await admin.from('campanha')
    .insert({ ...resto, barbearia_id: barbeariaId, mes: alvo.mes, ano: alvo.ano, ativo: true })
    .select('id').single()
  if (error || !nova) throw error ?? new Error('campanha não criada')
  const [{ data: serv }, { data: prem }] = await Promise.all([
    admin.from('campanha_servicos').select('emoji, nome, pontos, conta_como_assinatura, eh_servico_feedback').eq('campanha_id', origemId),
    admin.from('campanha_premios').select('posicao, valor').eq('campanha_id', origemId),
  ])
  if (serv?.length) await admin.from('campanha_servicos').insert((serv as Record<string, unknown>[]).map((x) => ({ ...x, campanha_id: nova.id })))
  if (prem?.length) await admin.from('campanha_premios').insert((prem as Record<string, unknown>[]).map((x) => ({ ...x, campanha_id: nova.id })))
  return true
}

// ═══════════════════════════════════════════════════════════════════════════
// DINHEIRO (na mesa, dia do lucro, previsão de queda)
// ═══════════════════════════════════════════════════════════════════════════

const doisDig = (n: number) => String(n).padStart(2, '0')
export const cicloAnterior = (c: Ciclo): Ciclo => (c.mes === 1 ? { mes: 12, ano: c.ano - 1 } : { mes: c.mes - 1, ano: c.ano })

/**
 * Contas do mês no Financeiro do titular (o login de sempre da barbearia):
 * a pagar da empresa que aparecem no mês + salários fixos. Comissões entram
 * pelo que o dono lançou, nunca calculadas. null = sem Financeiro.
 */
export async function lerContasDoMes(admin: Admin, barbeariaId: string, ciclo: Ciclo, comissoesLancadas: number): Promise<ContasDoMes | null> {
  const { data: users } = await admin.from('usuarios').select('id, origem, created_at')
    .eq('barbearia_id', barbeariaId).order('created_at', { ascending: true }).limit(10)
  const titular = ((users ?? []) as { id: string; origem: string | null }[]).find((u) => (u.origem ?? '') !== 'bm2_admin2')
  if (!titular) return null
  const { data: st } = await admin.from('financeiro_state').select('data').eq('user_id', titular.id).maybeSingle()
  const d = (st?.data ?? null) as { payables?: Conta[]; collaborators?: { type?: string; scope?: string; amount?: number }[] } | null
  if (!d) return null
  const ym = `${ciclo.ano}-${doisDig(ciclo.mes)}`
  const contas = (d.payables ?? [])
    .filter((b) => (b.scope ?? 'empresa') === 'empresa' && b.startMonth && apareceNoMes({ ...b, recurrence: b.recurrence ?? 'once' } as Conta, ym))
    .reduce((s, b) => s + valorNoMes(b, ym), 0)
  const salarios = (d.collaborators ?? [])
    .filter((c) => c.type === 'salario' && (c.scope ?? 'empresa') === 'empresa')
    .reduce((s, c) => s + (Number(c.amount) || 0), 0)
  if (contas + salarios <= 0) return null
  return { contas: Math.round(contas + salarios), comissoes: Math.round(comissoesLancadas) }
}

export async function equipeDoMes(admin: Admin, barbeariaId: string, c: Ciclo): Promise<BarbeiroMesa[]> {
  const [{ data: lanc }, { data: meta }, { data: barbs }] = await Promise.all([
    admin.from('lancamentos').select('barbeiro_id, comissao_acumulada, valor_faturamento, numero_atendimentos')
      .eq('barbearia_id', barbeariaId).eq('mes', c.mes).eq('ano', c.ano),
    admin.from('metas').select('id').eq('barbearia_id', barbeariaId).eq('mes', c.mes).eq('ano', c.ano).maybeSingle(),
    admin.from('barbeiros').select('id, nome, tipo').eq('barbearia_id', barbeariaId),
  ])
  const bronze = new Map<string, number>()
  if (meta?.id) {
    const { data: ind } = await admin.from('metas_individuais').select('barbeiro_id, bronze_comm').eq('meta_id', meta.id)
    for (const r of (ind ?? []) as { barbeiro_id: string; bronze_comm: number | null }[]) bronze.set(r.barbeiro_id, Number(r.bronze_comm) || 0)
  }
  const nomes = new Map(((barbs ?? []) as { id: string; nome: string; tipo: string | null }[]).filter((b) => b.tipo !== 'recepcionista').map((b) => [b.id, b.nome]))
  return ((lanc ?? []) as { barbeiro_id: string; comissao_acumulada: number | null; valor_faturamento: number | null; numero_atendimentos: number | null }[])
    .filter((l) => nomes.has(l.barbeiro_id))
    .map((l) => ({
      id: l.barbeiro_id,
      nome: nomes.get(l.barbeiro_id)!,
      valor: Number(l.comissao_acumulada) || 0,
      faturamento: Number(l.valor_faturamento) || 0,
      atendimentos: Number(l.numero_atendimentos) || 0,
      bronze: bronze.get(l.barbeiro_id) ?? 0,
    }))
}

/** Faturamento do mês: o da casa (se lançado) ou a soma dos barbeiros. */
function faturamentoDoPainel(p: PainelDono): number {
  if (p.casa.fonte === 'faturamento') return p.casa.valor
  return p.equipe.reduce((s, b) => s + (Number(b.faturamento) || 0), 0)
}

export async function acrescentarDinheiro(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const id = p.barbearia.id
  const ciclo = { mes: p.ciclo.mes, ano: p.ciclo.ano }
  const i = p.calendario.indiceHoje
  if (i < 0) return

  // 1. Dinheiro na mesa: nos 5 primeiros dias, sobre o mês que fechou.
  if (i <= 4) {
    const ant = cicloAnterior(ciclo)
    const equipe = await equipeDoMes(admin, id, ant)
    const m = dinheiroNaMesa({ mes: ant.mes, ano: ant.ano, mesNome: nomeDoMes(ant.mes), rotuloBase: p.modo.rotuloBase, equipe })
    if (m) msgs.push(m)
  }

  // 2. Dia do lucro (e a barra das contas no resumo da manhã).
  const fat = faturamentoDoPainel(p)
  if (fat > 0) {
    const comissoes = p.equipe.reduce((s, b) => s + (Number(b.comissao) || 0), 0)
    const contas = await lerContasDoMes(admin, id, ciclo, comissoes)
    if (contas) {
      const manha = msgs.find((m) => m.tipo === 'manha-dono')
      if (manha) {
        const k = manha.blocos.findIndex((b) => b.t === 'barra')
        manha.blocos.splice(k >= 0 ? k + 1 : manha.blocos.length, 0, blocoContas(fat, contas))
      }
      const l = diaDoLucro({ mes: ciclo.mes, ano: ciclo.ano, mesNome: nomeDoMes(ciclo.mes), faturamento: fat, contas, diaDoCiclo: i + 1 })
      if (l) msgs.push(l)
    }
  }

  // 3. Previsão de queda: nos últimos 7 dias, pelo mesmo par de meses do ano passado.
  if (janelaDaQueda(p.calendario.dias.length, i)) {
    const prox = proximoCiclo(ciclo.mes, ciclo.ano)
    const [a, b] = await Promise.all([
      valoresDoMes(admin, id, ciclo.mes, ciclo.ano - 1).catch(() => null),
      valoresDoMes(admin, id, prox.mes, prox.ano - 1).catch(() => null),
    ])
    const casaDe = (v: Awaited<ReturnType<typeof valoresDoMes>> | null) => (!v ? 0 : p.casa.fonte === 'faturamento' ? v.faturamento : v.soma)
    const q = previsaoDeQueda({
      alvo: prox,
      atualNome: nomeDoMes(ciclo.mes),
      alvoNome: nomeDoMes(prox.mes),
      anoPassadoAtual: casaDe(a),
      anoPassadoAlvo: casaDe(b),
      atual: p.casa.projecao?.esperado ?? p.casa.valor,
    })
    if (q) msgs.push(q)
  }
}

/**
 * Base da "meta de trás pra frente": média de faturamento dos últimos 3 meses
 * fechados e, se houver Financeiro, quanto sobrou de cada R$ 100 no último
 * mês fechado (faturamento − contas − comissões lançadas).
 */
export async function baseDoTrasPraFrente(admin: Admin, p: PainelDono): Promise<{
  media: number | null
  margem: { valor: number; mesNome: string } | null
}> {
  const id = p.barbearia.id
  const meses: Ciclo[] = []
  for (let i = 0, c: Ciclo = { mes: p.ciclo.mes, ano: p.ciclo.ano }; i < 3; i++) {
    c = cicloAnterior(c)
    meses.push(c)
  }
  const valores = await Promise.all(meses.map((c) => valoresDoMes(admin, id, c.mes, c.ano)))
  const fats = valores.map((v) => v.faturamento).filter((v) => v > 0)
  const media = fats.length ? Math.round(fats.reduce((s, v) => s + v, 0) / fats.length) : null

  let margem: { valor: number; mesNome: string } | null = null
  const ultimo = meses[0]
  const fatUltimo = valores[0].faturamento
  if (fatUltimo > 0) {
    const { data: lanc } = await admin.from('lancamentos').select('valor_comissao')
      .eq('barbearia_id', id).eq('mes', ultimo.mes).eq('ano', ultimo.ano)
    const comissoes = ((lanc ?? []) as { valor_comissao: number | string | null }[]).reduce((s, l) => s + (Number(l.valor_comissao) || 0), 0)
    const contas = await lerContasDoMes(admin, id, ultimo, comissoes)
    if (contas) {
      const m = Math.round(((fatUltimo - contas.contas - contas.comissoes) / fatUltimo) * 100)
      if (m >= 3 && m <= 70) margem = { valor: m, mesNome: nomeDoMes(ultimo.mes) }
    }
  }
  return { media, margem }
}
