'use server'

import { revalidatePath } from 'next/cache'
import { donoOuErro, falha, type Resultado, type SessaoDono } from '@/lib/tarefix/dono'
import { ROTINA_DONO } from '@/lib/tarefix/rotinaDono'
import { SUGESTOES_MENSAIS } from '@/lib/tarefix/sugestoesMensais'

type SessaoDonoDb = SessaoDono['db']
import { lerHorario, lerMinutos } from '@/lib/tarefix/prazo'
import { mesmoTitulo, modelosParaCopiar } from '@/lib/tarefix/sugestoes'
import { lerRepeticao, prazoMaximo, textoPosicao, type Repeticao } from '@/lib/tarefix/repeticao'
import { NOMES_DIAS_CURTOS, hojeSP } from '@/lib/tarefix/datas'

/** Lê "fazer até" e "tempo estimado" do formulário (ou devolve a mensagem de erro). */
function lerPrazo(d: { horario_inicio: string; horario_limite: string; tempo_estimado_min: string; continua: boolean; peso: number }) {
  const peso = Math.round(Number(d.peso))
  if (![1, 2, 3].includes(peso)) return 'Peso precisa ser 1, 2 ou 3.'
  // Do dia todo: não tem horário nem tempo (vale o dia inteiro).
  if (d.continua) return { continua: true, peso, horario_inicio: null, horario_limite: null, tempo_estimado_min: null }
  const horario_inicio = lerHorario(d.horario_inicio)
  if (horario_inicio === undefined) return 'Hora de começar inválida. Use HH:MM.'
  const horario_limite = lerHorario(d.horario_limite)
  if (horario_limite === undefined) return 'Horário "fazer até" inválido. Use HH:MM.'
  const tempo_estimado_min = lerMinutos(d.tempo_estimado_min)
  if (tempo_estimado_min === undefined) return 'Tempo estimado: de 1 a 600 minutos.'
  if (horario_inicio && horario_limite && horario_limite <= horario_inicio) return '"Fazer até" precisa ser depois da hora de começar.'
  return { continua: false, peso, horario_inicio, horario_limite, tempo_estimado_min }
}

function revalidar() {
  revalidatePath('/tarefix/painel', 'layout')
  revalidatePath('/v2', 'layout')  // as mesmas telas dentro do BarberMeta 2.0
}

export type DadosModelo = {
  id?: string
  colaborador_id: string
  titulo: string
  descricao: string
  dias_semana: number[]
  exige_foto: boolean
  ativo: boolean
  continua: boolean // vale o dia todo
  peso: number // 1..3
  horario_inicio: string // 'HH:MM' ou ''
  horario_limite: string // 'HH:MM' ou ''
  tempo_estimado_min: string // minutos ou ''
  checklist?: string[]
  categoria_id?: string | null
  inicio?: string // 'AAAA-MM-DD' ou '' (começa em)
  fim?: string // 'AAAA-MM-DD' ou '' (termina em)
  /** Toda semana, a cada 2 semanas ou todo mês (lib/tarefix/repeticao.ts). */
  repeticao: Repeticao
  /** Dias depois do início em que a quinzenal/mensal continua na tela (0 = só no dia). */
  prazo_dias: number
}

/** Repetição de uma sugestão copiada: quinzenal começa nesta semana; prazo dentro do que a regra permite. */
function repeticaoDaCopia(m: { repeticao?: unknown; prazo_dias?: number | null; dias_semana: number[] }) {
  const r = lerRepeticao(m.repeticao)
  if (r.tipo === 'semanal') return { repeticao: null, prazo_dias: 0 }
  const final = r.tipo === 'quinzenal' ? { ...r, base: hojeSP() } : r
  return { repeticao: final, prazo_dias: Math.max(0, Math.min(Math.floor(Number(m.prazo_dias) || 0), prazoMaximo(final, m.dias_semana))) }
}

/** Valida a repetição do formulário (ou devolve a mensagem de erro). */
function lerRepeticaoDoForm(d: DadosModelo, dias: number[]) {
  const bruto = (d.repeticao ?? { tipo: 'semanal' }) as Repeticao
  // quinzenal sem semana de referência: começa nesta semana
  const r = lerRepeticao(bruto.tipo === 'quinzenal' && !bruto.base ? { ...bruto, base: hojeSP() } : bruto)
  if (bruto.tipo !== r.tipo) return 'Confira o "Repetir": falta escolher os dias.'
  if (dias.length === 0) return r.tipo === 'semanal' || r.tipo === 'quinzenal' ? 'Escolha pelo menos um dia da semana.' : 'Escolha os dias de trabalho.'
  if (r.tipo === 'mensal_posicao' && !dias.includes(r.dia)) return `Marque ${NOMES_DIAS_CURTOS[r.dia]} nos dias de trabalho (a tarefa cai ${r.dia === 0 || r.dia === 6 ? 'no' : 'na'} ${textoPosicao(r.semana, r.dia)}).`
  const prazo = r.tipo === 'semanal' ? 0 : Math.max(0, Math.min(Math.floor(Number(d.prazo_dias) || 0), prazoMaximo(r, dias)))
  return { repeticao: r.tipo === 'semanal' ? null : r, prazo_dias: prazo }
}

export async function salvarModelo(d: DadosModelo): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const titulo = d.titulo.trim()
  if (!titulo) return { ok: false, erro: 'Dê um título para a tarefa.' }
  const dias = Array.from(new Set(d.dias_semana.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))).sort()
  const repete = lerRepeticaoDoForm(d, dias)
  if (typeof repete === 'string') return { ok: false, erro: repete }
  const prazo = lerPrazo(d)
  if (typeof prazo === 'string') return { ok: false, erro: prazo }
  const periodo = lerPeriodo(d.inicio, d.fim)
  if (typeof periodo === 'string') return { ok: false, erro: periodo }
  const linha = {
    titulo, descricao: d.descricao.trim() || null, dias_semana: dias, exige_foto: d.exige_foto, ativo: d.ativo, ...prazo, ...periodo, ...repete,
    checklist: lerChecklist(d.checklist), categoria_id: await lerCategoria(s.db, d.categoria_id),
  }

  if (d.id) {
    const { error } = await s.db.from('tarefas_modelo').update(linha).eq('id', d.id)
    if (error) return falha(error)
  } else {
    // nova tarefa vai para o fim da lista
    const { data: ultima } = await s.db
      .from('tarefas_modelo')
      .select('ordem')
      .eq('colaborador_id', d.colaborador_id)
      .order('ordem', { ascending: false })
      .limit(1)
      .maybeSingle()
    const { error } = await s.db.from('tarefas_modelo').insert({
      ...linha,
      empresa_id: s.empresa.id,
      colaborador_id: d.colaborador_id,
      ordem: (ultima?.ordem ?? -1) + 1,
    })
    if (error) return falha(error)
  }
  revalidar()
  return { ok: true }
}

export async function excluirModelo(id: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  // Dias que já aconteceram guardaram uma cópia em tarefas_dia: o histórico não muda.
  const { error } = await s.db.from('tarefas_modelo').delete().eq('id', id)
  if (error) return falha(error)
  revalidar()
  return { ok: true }
}

export async function reordenarModelos(colaboradorId: string, ids: string[]): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const resultados = await Promise.all(
    ids.map((id, ordem) => s.db.from('tarefas_modelo').update({ ordem }).eq('id', id).eq('colaborador_id', colaboradorId))
  )
  const erro = resultados.find((r) => r.error)?.error
  if (erro) return falha(erro)
  revalidar()
  return { ok: true }
}

export type DadosAvulsa = {
  id?: string
  colaborador_id: string
  titulo: string
  descricao: string
  data: string
  exige_foto: boolean
  continua: boolean
  peso: number
  horario_inicio: string
  horario_limite: string
  tempo_estimado_min: string
  checklist?: string[]
  categoria_id?: string | null
}

/** "Começa em" / "Termina em" (opcionais). */
function lerPeriodo(inicio?: string, fim?: string): { inicio: string | null; fim: string | null } | string {
  const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
  const i = data(inicio)
  const f = data(fim)
  if (i && f && f < i) return '"Termina em" precisa ser depois de "Começa em".'
  return { inicio: i, fim: f }
}

/** Checklist limpo: até 20 itens de até 80 caracteres, sem vazios. */
function lerChecklist(v: unknown): string[] {
  return (Array.isArray(v) ? v : [])
    .map((x) => String(x ?? '').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 20)
}

/** Categoria só se for da própria empresa (RLS confere). */
async function lerCategoria(db: SessaoDonoDb, id: string | null | undefined): Promise<string | null> {
  if (!id) return null
  const { data } = await db.from('categorias').select('id').eq('id', id).maybeSingle()
  return data?.id ?? null
}

export async function salvarAvulsa(d: DadosAvulsa): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const titulo = d.titulo.trim()
  if (!titulo) return { ok: false, erro: 'Dê um título para a tarefa.' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.data)) return { ok: false, erro: 'Escolha a data.' }
  const prazo = lerPrazo(d)
  if (typeof prazo === 'string') return { ok: false, erro: prazo }
  const linha = {
    titulo, descricao: d.descricao.trim() || null, data: d.data, exige_foto: d.exige_foto, ...prazo,
    checklist: lerChecklist(d.checklist), categoria_id: await lerCategoria(s.db, d.categoria_id),
  }
  const { error } = d.id
    ? await s.db.from('tarefas_avulsas').update(linha).eq('id', d.id)
    : await s.db.from('tarefas_avulsas').insert({ ...linha, empresa_id: s.empresa.id, colaborador_id: d.colaborador_id })
  if (error) return falha(error)
  revalidar()
  return { ok: true }
}

export async function excluirAvulsa(id: string): Promise<Resultado> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const { error } = await s.db.from('tarefas_avulsas').delete().eq('id', id)
  if (error) return falha(error)
  revalidar()
  return { ok: true }
}

/** Campos de um modelo que vão junto quando ele é copiado para outra pessoa. */
const CAMPOS_COPIA = 'id, titulo, descricao, dias_semana, horario_inicio, horario_limite, tempo_estimado_min, continua, peso, exige_foto, checklist, repeticao, prazo_dias'

/**
 * Copia sugestões (tarefas da barbearia de referência, as fixas e as que o
 * dono já criou para outros da equipe) para um colaborador.
 * Pula as que ele já tem com o mesmo título. Depois, cada uma é editável normalmente.
 */
export async function adicionarSugestoes(colaboradorId: string, ids: string[]): Promise<{ ok: true; adicionadas: number } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  // RLS: só encontra colaborador da própria empresa
  const { data: colab } = await s.db.from('colaboradores').select('id, eh_dono').eq('id', colaboradorId).maybeSingle()
  if (!colab) return { ok: false, erro: 'Colaborador não encontrado.' }
  // Meu dia: a sugestão de rotina entra na categoria com o mesmo nome do grupo
  const { data: cats } = colab.eh_dono ? await s.db.from('categorias').select('id, nome') : { data: [] as { id: string; nome: string }[] }
  const categoriaDo = (grupo?: string) => (cats ?? []).find((c) => c.nome === grupo)?.id ?? null
  const fixas = [...ROTINA_DONO.grupos.flatMap((g) => g.itens), ...SUGESTOES_MENSAIS].filter((x) => ids.includes(x.id))
  const idsBanco = ids.filter((id) => !id.startsWith('rotina-')).slice(0, 200)
  // do banco: da barbearia de referência e das tarefas que o dono já criou para a própria equipe (RLS: só a empresa dele)
  const [daReferencia, daEquipe] = await Promise.all([
    modelosParaCopiar(idsBanco),
    idsBanco.length ? s.db.from('tarefas_modelo').select(CAMPOS_COPIA).in('id', idsBanco).then((r) => r.data ?? []) : Promise.resolve([]),
  ])
  const vistos = new Set<string>()
  const origem = [...fixas, ...daReferencia, ...daEquipe].filter((m) => !vistos.has(m.id) && Boolean(vistos.add(m.id)))
  if (origem.length === 0) return { ok: false, erro: 'Escolha pelo menos uma sugestão.' }

  const { data: atuais } = await s.db.from('tarefas_modelo').select('titulo, ordem').eq('colaborador_id', colaboradorId)
  let ordem = Math.max(-1, ...(atuais ?? []).map((t) => t.ordem ?? 0))
  const ordemPedida = new Map(ids.map((id, i) => [id, i]))
  const titulosNovos: string[] = []
  const novas = origem
    .filter((m) => !(atuais ?? []).some((t) => mesmoTitulo(t.titulo, m.titulo)))
    // a mesma tarefa marcada em dois grupos entra uma vez só
    .filter((m) => !titulosNovos.some((t) => mesmoTitulo(t, m.titulo)) && Boolean(titulosNovos.push(m.titulo)))
    .sort((a, b) => (ordemPedida.get(a.id) ?? 0) - (ordemPedida.get(b.id) ?? 0))
    .map((m) => ({
      empresa_id: s.empresa.id,
      colaborador_id: colaboradorId,
      titulo: m.titulo,
      descricao: m.descricao,
      dias_semana: m.dias_semana,
      horario_inicio: m.continua ? null : m.horario_inicio,
      horario_limite: m.continua ? null : m.horario_limite,
      tempo_estimado_min: m.continua ? null : m.tempo_estimado_min,
      continua: Boolean(m.continua),
      peso: m.peso || 1,
      exige_foto: Boolean(m.exige_foto),
      checklist: m.checklist ?? [],
      ...repeticaoDaCopia(m),
      categoria_id: 'grupo' in m ? categoriaDo((m as { grupo?: string }).grupo) : null,
      ativo: true,
      ordem: ++ordem,
    }))
  if (novas.length === 0) return { ok: true, adicionadas: 0 }
  const { error } = await s.db.from('tarefas_modelo').insert(novas)
  if (error) return { ok: false, erro: (falha(error) as { erro: string }).erro }
  revalidar()
  return { ok: true, adicionadas: novas.length }
}

/**
 * "Copiar para outros da equipe": copia uma tarefa (como está salva) para as
 * pessoas escolhidas. Recorrente: pula quem já tem uma com o mesmo título.
 * Avulsa: pula quem já tem a mesma no mesmo dia. A categoria (só do Meu dia) não vai junto.
 */
export async function copiarParaEquipe(
  tipo: 'modelo' | 'avulsa',
  id: string,
  destinos: string[]
): Promise<{ ok: true; copiadas: string[]; jaTinham: string[] } | { ok: false; erro: string }> {
  const s = await donoOuErro()
  if ('ok' in s) return s
  const pedidos = Array.from(new Set(destinos)).slice(0, 50)
  if (pedidos.length === 0) return { ok: false, erro: 'Escolha pelo menos uma pessoa.' }
  // RLS: só a equipe da própria empresa; o "Eu" do dono não recebe cópia por aqui
  const { data: colabs } = await s.db.from('colaboradores').select('id, nome').in('id', pedidos).eq('eh_dono', false)
  const alvo = (colabs ?? []) as { id: string; nome: string }[]
  if (alvo.length === 0) return { ok: false, erro: 'Colaborador não encontrado.' }
  const nome = (cid: string) => alvo.find((c) => c.id === cid)?.nome.split(' ')[0] ?? ''

  if (tipo === 'modelo') {
    const { data: m } = await s.db.from('tarefas_modelo').select(`${CAMPOS_COPIA}, ativo, inicio, fim`).eq('id', id).maybeSingle()
    if (!m) return { ok: false, erro: 'Tarefa não encontrada.' }
    const { data: existentes } = await s.db.from('tarefas_modelo').select('colaborador_id, titulo, ordem').in('colaborador_id', alvo.map((c) => c.id))
    const jaTinham: string[] = []
    const novas = []
    for (const c of alvo) {
      const deles = (existentes ?? []).filter((e) => e.colaborador_id === c.id)
      if (deles.some((e) => mesmoTitulo(e.titulo, m.titulo))) {
        jaTinham.push(nome(c.id))
        continue
      }
      novas.push({
        empresa_id: s.empresa.id,
        colaborador_id: c.id,
        titulo: m.titulo,
        descricao: m.descricao,
        dias_semana: m.dias_semana,
        horario_inicio: m.horario_inicio,
        horario_limite: m.horario_limite,
        tempo_estimado_min: m.tempo_estimado_min,
        continua: Boolean(m.continua),
        peso: m.peso || 1,
        exige_foto: Boolean(m.exige_foto),
        checklist: m.checklist ?? [],
        repeticao: m.repeticao ?? null, // quinzenal mantém a mesma semana de referência: cai junto com a original
        prazo_dias: m.prazo_dias ?? 0,
        inicio: m.inicio,
        fim: m.fim,
        ativo: m.ativo !== false,
        categoria_id: null,
        ordem: Math.max(-1, ...deles.map((e) => e.ordem ?? 0)) + 1,
      })
    }
    if (novas.length > 0) {
      const { error } = await s.db.from('tarefas_modelo').insert(novas)
      if (error) return { ok: false, erro: (falha(error) as { erro: string }).erro }
      revalidar()
    }
    return { ok: true, copiadas: novas.map((n) => nome(n.colaborador_id)), jaTinham }
  }

  const { data: a } = await s.db
    .from('tarefas_avulsas')
    .select('titulo, descricao, data, exige_foto, horario_inicio, horario_limite, tempo_estimado_min, continua, peso, checklist')
    .eq('id', id)
    .maybeSingle()
  if (!a) return { ok: false, erro: 'Tarefa não encontrada.' }
  const doDia = a.data
    ? await s.db.from('tarefas_avulsas').select('colaborador_id, titulo').in('colaborador_id', alvo.map((c) => c.id)).eq('data', a.data)
    : { data: [] as { colaborador_id: string; titulo: string }[] }
  const jaTinham: string[] = []
  const novas = []
  for (const c of alvo) {
    if ((doDia.data ?? []).some((e) => e.colaborador_id === c.id && mesmoTitulo(e.titulo, a.titulo))) {
      jaTinham.push(nome(c.id))
      continue
    }
    novas.push({ ...a, checklist: a.checklist ?? [], categoria_id: null, empresa_id: s.empresa.id, colaborador_id: c.id })
  }
  if (novas.length > 0) {
    const { error } = await s.db.from('tarefas_avulsas').insert(novas)
    if (error) return { ok: false, erro: (falha(error) as { erro: string }).erro }
    revalidar()
  }
  return { ok: true, copiadas: novas.map((n) => nome(n.colaborador_id)), jaTinham }
}
