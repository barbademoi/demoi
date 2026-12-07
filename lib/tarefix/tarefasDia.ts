import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { agoraSP, anoMesDe, datasDoMes, diaDaSemana, diaFechado, hojeSP, somarDias } from '@/lib/tarefix/datas'
import type { Colaborador, Empresa, ItemChecklist, TarefaAvulsa, TarefaDia, TarefaModelo } from '@/lib/tarefix/tipos'
import { ordenarPorPrazo } from '@/lib/tarefix/prazo'
import { valeNoDia } from '@/lib/tarefix/periodo'
import { aindaNoPrazo, apareceNoDia, ehSemanal, lerRepeticao, ocorrencias, prazoDe, seloDe } from '@/lib/tarefix/repeticao'

/**
 * Geração das tarefas do dia — SEM cron.
 *
 * gerarTarefasDoDia / gerarTarefasPeriodo criam em tarefas_dia (upsert pela
 * UNIQUE colaborador+data+origem+origem_id, sem sobrescrever o que já existe)
 * as tarefas dos modelos ativos daquele dia da semana + as avulsas da data.
 * Título/descrição/exige_foto são copiados: editar o modelo depois não muda
 * dias passados.
 *
 * Não gera nada: em folga, antes do cadastro do colaborador, depois de hoje,
 * nem em mês já fechado.
 *
 * Quinzenais e mensais (lib/tarefix/repeticao.ts): cada ocorrência vira UMA
 * linha, no dia mais recente do prazo que já chegou. Com prazo, a linha
 * pendente "anda" para hoje até ser feita (o dia anterior não conta); feita,
 * não volta mais naquela ocorrência.
 *
 * Em dia ainda ABERTO (hoje antes do fechamento), também sincroniza as
 * pendentes com os modelos atuais: some a tarefa pausada/excluída/sem aquele
 * dia, e título/ordem acompanham a edição.
 *
 * Usa service role: quem chama já validou o acesso (dono ou colaborador).
 */

type Db = ReturnType<typeof createTarefixAdmin>
type ColabMin = Pick<Colaborador, 'id' | 'empresa_id' | 'criado_em'> & { eh_dono?: boolean }
type EmpresaMin = Pick<Empresa, 'id' | 'horario_fechamento'> & { pessoal?: Empresa['pessoal'] }

const ORDEM_AVULSAS = 1000

export async function gerarTarefasPeriodo(colab: ColabMin, empresa: EmpresaMin, datas: string[], db: Db = createTarefixAdmin()) {
  const hoje = hojeSP()
  const inicio = agoraSP(new Date(colab.criado_em)).data
  const alvo = datas.filter((d) => d <= hoje && d >= inicio)
  if (alvo.length === 0) return

  const min = alvo[0]
  const max = alvo[alvo.length - 1]
  const meses = Array.from(new Set(alvo.map(anoMesDe)))

  // Meu dia: avulsa que ficou pendente num dia anterior passa para hoje.
  if (colab.eh_dono && alvo.includes(hoje) && empresa.pessoal?.passar_para_amanha !== false) await passarParaHoje(colab, hoje, db)

  const [{ data: modelos }, { data: avulsas }, { data: folgas }, { data: fechados }, { data: existentes }] = await Promise.all([
    db.from('tarefas_modelo').select('*').eq('colaborador_id', colab.id).eq('ativo', true),
    db.from('tarefas_avulsas').select('*').eq('colaborador_id', colab.id).gte('data', min).lte('data', max),
    // folgas de antes também: a ocorrência que caiu numa folga começa no próximo dia de trabalho
    db.from('folgas').select('data').eq('colaborador_id', colab.id).gte('data', somarDias(min, -40)).lte('data', max),
    db.from('meses_fechados').select('ano_mes').eq('empresa_id', colab.empresa_id).in('ano_mes', meses),
    db.from('tarefas_dia').select('data').eq('colaborador_id', colab.id).gte('data', min).lte('data', max),
  ])

  const diasFolga = new Set((folgas ?? []).map((f) => f.data))
  const mesesFechados = new Set((fechados ?? []).map((f) => f.ano_mes))
  const diasComTarefas = new Set((existentes ?? []).map((t) => t.data))
  // Dia FECHADO que já tem tarefas não muda mais (senão uma tarefa criada hoje
  // entraria nos dias passados e derrubaria o % de quem já fechou o dia).
  // Dia fechado ainda sem nenhuma linha (ninguém abriu) é gerado uma vez.
  const datasValidas = alvo.filter(
    (d) =>
      !diasFolga.has(d) &&
      !mesesFechados.has(anoMesDe(d)) &&
      !(diasComTarefas.has(d) && diaFechado(d, empresa.horario_fechamento))
  )
  if (datasValidas.length === 0) return

  const linhas: Linha[] = []
  for (const data of datasValidas) {
    const dow = diaDaSemana(data)
    const aberto = !diaFechado(data, empresa.horario_fechamento)
    for (const m of (modelos ?? []) as TarefaModelo[]) {
      if (!ehSemanal(m) || !m.dias_semana.includes(dow) || !valeNoDia(m, data)) continue
      // gerando um dia passado tardiamente: só vale modelo que já existia naquele dia
      if (!aberto && agoraSP(new Date(m.criado_em)).data > data) continue
      linhas.push({
        empresa_id: colab.empresa_id, colaborador_id: colab.id, data, origem: 'modelo', origem_id: m.id,
        titulo: m.titulo, descricao: m.descricao, exige_foto: m.exige_foto, ordem: m.ordem,
        horario_inicio: m.horario_inicio ?? null, horario_limite: m.horario_limite ?? null, tempo_estimado_min: m.tempo_estimado_min ?? null,
        continua: m.continua ?? false, peso: m.peso ?? 1,
        categoria_id: m.categoria_id ?? null, checklist: (m.checklist ?? []).map((t) => ({ t, f: false })),
      })
    }
    ;((avulsas ?? []) as TarefaAvulsa[])
      .filter((a) => a.data === data)
      .forEach((a, i) => {
        linhas.push({
          empresa_id: colab.empresa_id, colaborador_id: colab.id, data, origem: 'avulsa', origem_id: a.id,
          titulo: a.titulo, descricao: a.descricao, exige_foto: a.exige_foto, ordem: ORDEM_AVULSAS + i,
          horario_inicio: a.horario_inicio ?? null, horario_limite: a.horario_limite ?? null, tempo_estimado_min: a.tempo_estimado_min ?? null,
          continua: a.continua ?? false, peso: a.peso ?? 1,
          categoria_id: a.categoria_id ?? null, checklist: (a.checklist ?? []).map((t) => ({ t, f: false })),
        })
      })
  }

  await ocorrenciasDoPeriodo(colab, empresa, (modelos ?? []) as TarefaModelo[], datasValidas, diasFolga, linhas, db)

  if (linhas.length > 0) {
    const { error } = await db
      .from('tarefas_dia')
      .upsert(linhas, { onConflict: 'colaborador_id,data,origem,origem_id', ignoreDuplicates: true })
    if (error) throw new Error(`Falha ao gerar tarefas: ${error.message}`)
  }

  // Dia de hoje ainda aberto: alinhar as PENDENTES com os modelos/avulsas atuais.
  if (datasValidas.includes(hoje) && !diaFechado(hoje, empresa.horario_fechamento)) {
    const esperadas = new Map(linhas.filter((l) => l.data === hoje).map((l) => [`${l.origem}:${l.origem_id}`, l]))
    const { data: pendentes } = await db
      .from('tarefas_dia')
      .select('id, origem, origem_id, titulo, descricao, exige_foto, ordem, horario_inicio, horario_limite, tempo_estimado_min, continua, peso, categoria_id, checklist, ajustada, prazo_ate, selo')
      .eq('colaborador_id', colab.id)
      .eq('data', hoje)
      .eq('status', 'pendente')
    const remover: string[] = []
    for (const p of pendentes ?? []) {
      const e = esperadas.get(`${p.origem}:${p.origem_id}`)
      if (!e) {
        remover.push(p.id)
      } else {
        // horário mudado só hoje (+1h no Meu dia): a edição do modelo não desfaz
        const hIni = p.ajustada ? p.horario_inicio : e.horario_inicio
        const hLim = p.ajustada ? p.horario_limite : e.horario_limite
        const listaAtual = (Array.isArray(p.checklist) ? p.checklist : []) as ItemChecklist[]
        const lista = (e.checklist ?? []).map((i) => ({ t: i.t, f: listaAtual.some((x) => x.t === i.t && x.f) }))
        if (
          e.titulo !== p.titulo || e.descricao !== p.descricao || e.exige_foto !== p.exige_foto || e.ordem !== p.ordem ||
          mesmoHorario(hLim) !== mesmoHorario(p.horario_limite) || mesmoHorario(hIni) !== mesmoHorario(p.horario_inicio) ||
          (e.tempo_estimado_min ?? null) !== (p.tempo_estimado_min ?? null) || e.continua !== (p.continua ?? false) || e.peso !== (p.peso ?? 1) ||
          (e.categoria_id ?? null) !== (p.categoria_id ?? null) || JSON.stringify(lista) !== JSON.stringify(listaAtual) ||
          (e.prazo_ate ?? null) !== (p.prazo_ate ?? null) || (e.selo ?? null) !== (p.selo ?? null)
        ) {
          await db
            .from('tarefas_dia')
            .update({ titulo: e.titulo, descricao: e.descricao, exige_foto: e.exige_foto, ordem: e.ordem, horario_inicio: hIni, horario_limite: hLim, tempo_estimado_min: e.tempo_estimado_min, continua: e.continua, peso: e.peso, categoria_id: e.categoria_id ?? null, checklist: lista, prazo_ate: e.prazo_ate ?? null, selo: e.selo ?? null })
            .eq('id', p.id)
        }
      }
    }
    if (remover.length) await db.from('tarefas_dia').delete().in('id', remover)
  }
}

type Linha = Omit<TarefaDia, 'id' | 'status' | 'feita_em' | 'foto_path' | 'motivo_reprovacao' | 'reprovada_em' | 'autoavaliacao' | 'observacao' | 'observacao_em' | 'ajustada' | 'veio_de'>

/**
 * Quinzenais e mensais: para cada ocorrência que encosta nos dias gerados,
 * acha o dia mais recente do prazo que pode receber a tarefa (sem folga, mês
 * aberto, dia fechado só se ainda não tinha nada) e garante a linha lá:
 * - já feita nessa ocorrência: nada;
 * - pendente (ou reprovada) num dia anterior: a linha anda para esse dia;
 * - nenhuma linha ainda: cria.
 * Acrescenta em `linhas` o que precisa existir (o upsert ignora o que já existe).
 */
async function ocorrenciasDoPeriodo(colab: ColabMin, empresa: EmpresaMin, modelos: TarefaModelo[], datasValidas: string[], folgas: Set<string>, linhas: Linha[], db: Db) {
  const repetidas = modelos.filter((m) => !ehSemanal(m))
  if (!repetidas.length || !datasValidas.length) return
  const min = datasValidas[0]
  const max = datasValidas[datasValidas.length - 1]
  const { data: existentes } = await db
    .from('tarefas_dia')
    .select('id, origem_id, ocorrencia, data, status, veio_de')
    .eq('colaborador_id', colab.id)
    .eq('origem', 'modelo')
    .in('origem_id', repetidas.map((m) => m.id))
    .not('ocorrencia', 'is', null)
    .gte('ocorrencia', somarDias(min, -60))
  for (const m of repetidas) {
    const selo = seloDe(lerRepeticao(m.repeticao))
    const prazo = prazoDe(m)
    const criadoEm = agoraSP(new Date(m.criado_em)).data
    for (const o of ocorrencias(m, min, max, folgas)) {
      const daOcorrencia = (existentes ?? []).filter((l) => l.origem_id === m.id && l.ocorrencia === o.nominal)
      if (daOcorrencia.some((l) => l.status === 'feita')) continue
      // dia passado gerado tardiamente: só vale tarefa que já existia naquele dia
      const candidatos = datasValidas.filter((d) => d >= o.inicio && d <= o.fim && (!diaFechado(d, empresa.horario_fechamento) || criadoEm <= d))
      if (!candidatos.length) continue
      const dia = candidatos[candidatos.length - 1]
      const atual = daOcorrencia.find((l) => l.status === 'pendente' || l.status === 'reprovada')
      if (atual && atual.data > dia) continue
      if (atual && atual.data < dia) {
        const { error } = await db.from('tarefas_dia').update({ data: dia, veio_de: atual.veio_de ?? atual.data }).eq('id', atual.id)
        if (error) continue // já existe uma linha dela nesse dia: fica onde está
      }
      linhas.push({
        empresa_id: colab.empresa_id, colaborador_id: colab.id, data: dia, origem: 'modelo', origem_id: m.id,
        titulo: m.titulo, descricao: m.descricao, exige_foto: m.exige_foto, ordem: m.ordem,
        horario_inicio: m.horario_inicio ?? null, horario_limite: m.horario_limite ?? null, tempo_estimado_min: m.tempo_estimado_min ?? null,
        continua: m.continua ?? false, peso: m.peso ?? 1,
        categoria_id: m.categoria_id ?? null, checklist: (m.checklist ?? []).map((t) => ({ t, f: false })),
        ocorrencia: o.nominal, prazo_ate: prazo > 0 ? o.fim : null, selo,
      })
    }
  }
}

/**
 * Meu dia: avulsas pendentes de dias anteriores (até 30 dias, mês aberto) vão
 * para hoje — a linha muda de data (o dia anterior não conta como "não feita")
 * e a avulsa de origem também, para a sincronização de hoje reconhecê-la.
 */
async function passarParaHoje(colab: ColabMin, hoje: string, db: Db) {
  const { data: atrasadas } = await db
    .from('tarefas_dia')
    .select('id, data, origem_id, veio_de')
    .eq('colaborador_id', colab.id)
    .eq('origem', 'avulsa')
    .eq('status', 'pendente')
    .lt('data', hoje)
    .gte('data', somarDias(hoje, -30))
  if (!atrasadas?.length) return
  const meses = Array.from(new Set(atrasadas.map((t) => anoMesDe(t.data))))
  const { data: fechados } = await db.from('meses_fechados').select('ano_mes').eq('empresa_id', colab.empresa_id).in('ano_mes', meses)
  const fechado = new Set((fechados ?? []).map((f) => f.ano_mes))
  for (const t of atrasadas) {
    if (fechado.has(anoMesDe(t.data))) continue
    await db.from('tarefas_avulsas').update({ data: hoje }).eq('id', t.origem_id)
    await db.from('tarefas_dia').update({ data: hoje, veio_de: t.veio_de ?? t.data }).eq('id', t.id)
  }
}

/** '09:00' e '09:00:00' são o mesmo horário. */
function mesmoHorario(h: string | null | undefined) {
  return h ? h.slice(0, 5) : null
}

export function gerarTarefasDoDia(colab: ColabMin, empresa: EmpresaMin, data: string, db?: Db) {
  return gerarTarefasPeriodo(colab, empresa, [data], db)
}

/* ---------------------------------------------------------------------- */
/* Leitura e cálculo                                                       */
/* ---------------------------------------------------------------------- */

export type Placar = { feitas: number; total: number; percentual: number; pontos: number; pontosTotal: number }

/**
 * Percentual = soma dos pesos das feitas ÷ soma de todos os pesos (reprovadas
 * e pendentes contam como não feitas; tarefa sem peso vale 1).
 * feitas/total continuam sendo a CONTAGEM de tarefas, para os textos "3 de 5".
 * Sem tarefas → null.
 */
export function placar(todas: { status: TarefaDia['status']; peso?: number | null; data?: string | null; prazo_ate?: string | null }[], hoje: string = hojeSP()): Placar | null {
  // adiada para amanhã não conta; quinzenal/mensal ainda no prazo também não (anda para o dia seguinte)
  const tarefas = todas.filter((t) => t.status !== 'adiada' && !aindaNoPrazo(t, hoje))
  const total = tarefas.length
  if (total === 0) return null
  const feitas = tarefas.filter((t) => t.status === 'feita').length
  const p = (t: { peso?: number | null }) => (t.peso && t.peso > 0 ? t.peso : 1)
  const pesoTotal = tarefas.reduce((n, t) => n + p(t), 0)
  const pesoFeito = tarefas.filter((t) => t.status === 'feita').reduce((n, t) => n + p(t), 0)
  return { feitas, total, percentual: Math.round((pesoFeito / pesoTotal) * 100), pontos: pesoFeito, pontosTotal: pesoTotal }
}

export async function lerDia(colaboradorId: string, data: string, db: Db = createTarefixAdmin()): Promise<TarefaDia[]> {
  const { data: linhas } = await db
    .from('tarefas_dia')
    .select('*')
    .eq('colaborador_id', colaboradorId)
    .eq('data', data)
  return ordenarPorPrazo((linhas ?? []) as TarefaDia[])
}

export type ResumoMes = {
  anoMes: string
  /**
   * Placar do MÊS INTEIRO (prévia): feitas até agora ÷ todas as tarefas do mês —
   * as que já existem nos dias que passaram (e hoje) + as previstas para os dias
   * que faltam (recorrentes ativas e avulsas já criadas, sem as folgas). Começa
   * baixo e vai enchendo até o fim do mês.
   */
  placar: Placar | null
  /** Placar só dos dias até hoje (ritmo; usado para comparar com o mês passado). */
  placarAteHoje: Placar | null
  /** O que ainda falta no mês: tarefas pendentes de hoje + previstas dos próximos dias. */
  restante: { tarefas: number; pontos: number; dias: number }
  porDia: Record<string, Placar | null> // só datas com tarefas (até hoje)
  extrasAprovadas: number
}

type Previsao = { colaborador: { id: string; criado_em: string } }

/**
 * Lê o mês. Com `previsao`, soma ao total as tarefas previstas dos dias que
 * ainda vão acontecer (para meses passados não há o que prever).
 * Chame gerarTarefasPeriodo antes se precisar garantir os dias até hoje.
 */
export async function lerMes(colaboradorId: string, anoMes: string, db: Db = createTarefixAdmin(), previsao?: Previsao): Promise<ResumoMes> {
  const hoje = hojeSP()
  const datas = datasDoMes(anoMes, hoje)
  const vazio = { anoMes, placar: null, placarAteHoje: null, restante: { tarefas: 0, pontos: 0, dias: 0 }, porDia: {}, extrasAprovadas: 0 }
  if (datas.length === 0 && !previsao) return vazio
  const ini = `${anoMes}-01`
  const fimMes = datasDoMes(anoMes).slice(-1)[0]
  const [{ data: linhas }, { count: extras }] = await Promise.all([
    datas.length
      ? db.from('tarefas_dia').select('data, status, peso, prazo_ate').eq('colaborador_id', colaboradorId).gte('data', ini).lte('data', datas[datas.length - 1])
      : Promise.resolve({ data: [] as { data: string; status: TarefaDia['status']; peso: number; prazo_ate: string | null }[] }),
    db.from('extras').select('*', { count: 'exact', head: true }).eq('colaborador_id', colaboradorId).eq('status', 'aprovada').gte('data', ini).lte('data', fimMes),
  ])
  const reais = (linhas ?? []) as { data: string; status: TarefaDia['status']; peso?: number | null; prazo_ate?: string | null }[]
  const porData: Record<string, typeof reais> = {}
  for (const l of reais) (porData[l.data] ??= []).push(l)
  const porDia: Record<string, Placar | null> = {}
  for (const [d, ts] of Object.entries(porData)) porDia[d] = placar(ts, hoje)

  // Previsão dos dias que faltam (depois de hoje), com as tarefas que já estão criadas.
  const previstas: { status: TarefaDia['status']; peso: number }[] = []
  let diasRestantes = 0
  if (previsao) {
    const inicio = agoraSP(new Date(previsao.colaborador.criado_em)).data
    const futuros = datasDoMes(anoMes).filter((d) => d > hoje && d >= inicio)
    if (futuros.length) {
      const [{ data: modelos }, { data: avulsas }, { data: folgas }] = await Promise.all([
        db.from('tarefas_modelo').select('dias_semana, peso, inicio, fim, repeticao, prazo_dias').eq('colaborador_id', colaboradorId).eq('ativo', true),
        db.from('tarefas_avulsas').select('data, peso').eq('colaborador_id', colaboradorId).gt('data', hoje).lte('data', fimMes),
        db.from('folgas').select('data').eq('colaborador_id', colaboradorId).gte('data', somarDias(hoje, -40)).lte('data', fimMes),
      ])
      const diasFolga = new Set((folgas ?? []).map((f) => f.data))
      for (const d of futuros) {
        if (diasFolga.has(d)) continue
        // quinzenal/mensal: conta uma vez, no dia em que a ocorrência começa
        const doDia = [
          ...((modelos ?? []) as { dias_semana: number[]; peso: number | null; inicio: string | null; fim: string | null; repeticao: unknown; prazo_dias: number }[]).filter((m) => apareceNoDia(m, d, diasFolga)),
          ...((avulsas ?? []) as { data: string; peso: number | null }[]).filter((a) => a.data === d),
        ]
        if (doDia.length) diasRestantes++
        for (const t of doDia) previstas.push({ status: 'pendente', peso: t.peso && t.peso > 0 ? t.peso : 1 })
      }
    }
  }

  const pendentesHoje = (porData[hoje] ?? []).filter((t) => t.status !== 'feita' && t.status !== 'adiada')
  const pesoDe = (t: { peso?: number | null }) => (t.peso && t.peso > 0 ? t.peso : 1)
  return {
    anoMes,
    // no mês inteiro, a quinzenal/mensal ainda no prazo entra como pendente (ela vai contar uma vez no mês)
    placar: placar([...reais.map((t) => ({ status: t.status, peso: t.peso })), ...previstas], hoje),
    placarAteHoje: placar(reais, hoje),
    restante: {
      tarefas: pendentesHoje.length + previstas.length,
      pontos: pendentesHoje.reduce((n, t) => n + pesoDe(t), 0) + previstas.reduce((n, t) => n + t.peso, 0),
      dias: diasRestantes + (pendentesHoje.length ? 1 : 0),
    },
    porDia,
    extrasAprovadas: extras ?? 0,
  }
}

/** Gera todos os dias do mês até hoje e devolve o resumo. */
export async function gerarELerMes(colab: ColabMin, empresa: EmpresaMin, anoMes: string, db: Db = createTarefixAdmin()) {
  await gerarTarefasPeriodo(colab, empresa, datasDoMes(anoMes, hojeSP()), db)
  return lerMes(colab.id, anoMes, db, { colaborador: colab })
}
