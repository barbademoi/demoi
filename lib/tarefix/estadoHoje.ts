import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { agoraSP, anoMesDe, diaFechado, hojeSP, mesAnterior, mesPorExtenso, minutosParaFechamento, somarDias, fimDoMes } from '@/lib/tarefix/datas'
import { gerarELerMes, gerarTarefasDoDia, lerDia, lerMes, placar, type Placar } from '@/lib/tarefix/tarefasDia'
import { niveisOrdenados, situacaoBonus, type SituacaoBonus } from '@/lib/tarefix/bonus'
import { aindaNoPrazo } from '@/lib/tarefix/repeticao'
import { carregarPlano, type PlanoTela } from '@/lib/tarefix/planoVendas'
import { extrafixLiberado } from '@/lib/tarefix/extrafix'
import type { Categoria, Colaborador, Empresa, ItemChecklist, TarefaDia, TomMensagens } from '@/lib/tarefix/tipos'

// NÃO é 'use server': recebe o colaborador já validado e não pode virar
// uma ação pública (senão qualquer um leria as tarefas de qualquer um).

const BUCKET = 'tarefix-provas'

/* ====================================================================== */
/* Estado da tela Hoje                                                     */
/* ====================================================================== */

export type TarefaTela = {
  id: string
  titulo: string
  descricao: string | null
  exige_foto: boolean
  status: 'pendente' | 'feita' | 'reprovada' | 'adiada'
  feita_em: string | null
  motivo_reprovacao: string | null
  foto_url: string | null
  horario_inicio: string | null // 'HH:MM'
  continua: boolean
  peso: number
  autoavaliacao: number | null
  observacao: string | null
  horario_limite: string | null // 'HH:MM'
  tempo_estimado_min: number | null
  categoria_id: string | null
  checklist: ItemChecklist[]
  veio_de: string | null // avulsa que passou de um dia anterior
  origem: 'modelo' | 'avulsa'
  selo: 'mes' | 'quinzena' | null // quinzenal/mensal
  prazo_ate: string | null // quinzenal/mensal com prazo: fica até este dia
}

/** Extras do Meu dia (só para o "colaborador" do próprio dono). */
export type PessoalTela = {
  categorias: Categoria[]
  algumDia: { id: string; titulo: string; categoria_id: string | null }[]
  proximas: { id: string; titulo: string; data: string; horario: string | null; categoria_id: string | null }[] // avulsas agendadas (próximos 60 dias)
  adiadas: number // empurradas para amanhã hoje
}

export type ExtraTela = { id: string; descricao: string; status: 'pendente' | 'aprovada' | 'recusada' }

export type EstadoHoje = {
  hoje: string
  fechado: boolean
  minutosParaFechar: number
  folga: boolean
  tarefas: TarefaTela[]
  dia: Placar | null
  mes: Placar | null // prévia do mês inteiro: feitas ÷ todas as tarefas do mês (inclusive as dos dias que faltam)
  mesRestante: { tarefas: number; pontos: number; dias: number }
  extrasHoje: ExtraTela[]
  extrasAprovadasMes: number
  /* ---- Meu mês, bônus e mensagens ---- */
  anoMes: string
  mesDias: Record<string, number | null> // % de cada dia com tarefas
  folgasMes: string[]
  bonus: SituacaoBonus | null // null = desligado ou escondido do colaborador
  sequencia: number // dias seguidos em 100% antes de hoje
  evolucao: number | null // pontos acima do mês passado (só se > 0)
  tom: TomMensagens
  liberarContinuasMin: number // check das tarefas do dia todo libera X min antes do fechamento
  pessoal: PessoalTela | null
  /** Plano de vendas do colaborador (null = sem plano). */
  vendas: PlanoTela | null
  /** Só plano de vendas (sem tarefas no mês): a tela vira a do plano, sem placar de tarefas. */
  soVendas: boolean
}

const paraTela = (t: TarefaDia, urls: Record<string, string>): TarefaTela => ({
  id: t.id,
  titulo: t.titulo,
  descricao: t.descricao,
  exige_foto: t.exige_foto,
  status: t.status,
  feita_em: t.feita_em,
  motivo_reprovacao: t.motivo_reprovacao,
  foto_url: t.foto_path ? urls[t.foto_path] ?? null : null,
  horario_inicio: t.horario_inicio ? t.horario_inicio.slice(0, 5) : null,
  horario_limite: t.horario_limite ? t.horario_limite.slice(0, 5) : null,
  tempo_estimado_min: t.tempo_estimado_min ?? null,
  continua: t.continua ?? false,
  peso: t.peso ?? 1,
  autoavaliacao: t.autoavaliacao ?? null,
  observacao: t.observacao ?? null,
  categoria_id: t.categoria_id ?? null,
  checklist: Array.isArray(t.checklist) ? t.checklist : [],
  veio_de: t.veio_de ?? null,
  origem: t.origem,
  selo: t.selo ?? null,
  prazo_ate: t.prazo_ate ?? null,
})

async function lerPessoal(colaborador: Colaborador, linhas: TarefaDia[], db: ReturnType<typeof createTarefixAdmin>): Promise<PessoalTela | null> {
  if (!colaborador.eh_dono) return null
  const hoje = hojeSP()
  const [{ data: categorias }, { data: ideias }, { data: futuras }] = await Promise.all([
    db.from('categorias').select('id, empresa_id, nome, cor, ordem').eq('empresa_id', colaborador.empresa_id).order('ordem').order('criado_em'),
    db.from('tarefas_avulsas').select('id, titulo, categoria_id').eq('colaborador_id', colaborador.id).is('data', null).order('criado_em'),
    db.from('tarefas_avulsas').select('id, titulo, data, horario_inicio, categoria_id').eq('colaborador_id', colaborador.id).gt('data', hoje).lte('data', somarDias(hoje, 60)).order('data'),
  ])
  return {
    categorias: (categorias ?? []) as Categoria[],
    algumDia: (ideias ?? []) as PessoalTela['algumDia'],
    proximas: (futuras ?? []).map((f) => ({ id: f.id, titulo: f.titulo, data: f.data, horario: f.horario_inicio ? String(f.horario_inicio).slice(0, 5) : null, categoria_id: f.categoria_id ?? null })),
    adiadas: linhas.filter((t) => t.status === 'adiada').length,
  }
}

export type Ctx = { colaborador: Colaborador; empresa: Empresa }

export async function montarEstado({ colaborador, empresa }: Ctx, gerar: boolean): Promise<EstadoHoje> {
  const db = createTarefixAdmin()
  const hoje = hojeSP()
  const anoMes = anoMesDe(hoje)

  // Ao abrir a tela: gera o mês todo até hoje (inclui hoje). Depois de uma ação: só lê.
  const resumoMes = gerar ? await gerarELerMes(colaborador, empresa, anoMes, db) : await lerMes(colaborador.id, anoMes, db, { colaborador })
  if (!gerar) await gerarTarefasDoDia(colaborador, empresa, hoje, db)

  const inicioSequencia = somarDias(hoje, -60)
  const [linhas, { data: folgasMes }, { data: extras }, { data: bonusCfg }, { data: recentes }, anterior] = await Promise.all([
    lerDia(colaborador.id, hoje, db),
    db.from('folgas').select('data').eq('colaborador_id', colaborador.id).gte('data', `${anoMes}-01`).lte('data', fimDoMes(anoMes)),
    db.from('extras').select('id, descricao, status').eq('colaborador_id', colaborador.id).eq('data', hoje).order('criado_em'),
    db.from('bonus_config').select('*').eq('empresa_id', empresa.id).maybeSingle(),
    db.from('tarefas_dia').select('data, status, prazo_ate').eq('colaborador_id', colaborador.id).gte('data', inicioSequencia).lt('data', hoje),
    mesPassado(colaborador.id, anoMes, db),
  ])
  const folga = (folgasMes ?? []).some((f) => f.data === hoje)

  // Sequência: dias com tarefas, de ontem para trás, todos 100% (folga/sem tarefa não quebra)
  const porDia: Record<string, { status: string; data: string; prazo_ate: string | null }[]> = {}
  for (const r of recentes ?? []) (porDia[r.data] ??= []).push(r)
  let sequencia = 0
  for (const d of Object.keys(porDia).sort().reverse()) {
    const contam = porDia[d].filter((t) => t.status !== 'adiada' && !aindaNoPrazo(t, hoje))
    if (!contam.length) continue
    if (contam.every((t) => t.status === 'feita')) sequencia++
    else break
  }

  const niveis = niveisOrdenados(bonusCfg?.niveis)
  const bonusVisivel = Boolean(bonusCfg?.ativo && bonusCfg?.mostrar_para_colaborador && niveis.length && !colaborador.sem_bonus)
  const pctMes = resumoMes.placar?.percentual ?? null
  // evolução: ritmo dos dias até hoje × resultado do mês passado (a prévia do mês ainda está enchendo)
  const ritmo = resumoMes.placarAteHoje?.percentual ?? null
  const evolucao = anterior !== null && ritmo !== null && ritmo > anterior ? ritmo - anterior : null

  // Miniaturas das fotos (links temporários do bucket privado)
  const caminhos = linhas.map((t) => t.foto_path).filter((p): p is string => Boolean(p))
  const urls: Record<string, string> = {}
  if (caminhos.length) {
    const { data: assinadas } = await db.storage.from(BUCKET).createSignedUrls(caminhos, 60 * 60)
    for (const a of assinadas ?? []) if (a.path && a.signedUrl) urls[a.path] = a.signedUrl
  }

  const vendas = colaborador.eh_dono || !extrafixLiberado(empresa) ? null : await carregarPlano(colaborador.id, hoje, db, empresa.id)
  // BarberMeta 2.0 (Turbo ligado): os itens da campanha que valem só pontos (cliente novo, assinatura...)
  if (vendas) {
    try {
      const { pontosDaCampanhaDoColaborador } = await import('@/lib/bm2/turboServidor')
      vendas.pontos = await pontosDaCampanhaDoColaborador(empresa.id, colaborador.id, hoje)
    } catch (e) {
      console.error('[turbo] pontos na tela de vendas:', e)
    }
  }

  return {
    hoje,
    fechado: diaFechado(hoje, empresa.horario_fechamento),
    minutosParaFechar: minutosParaFechamento(empresa.horario_fechamento),
    folga,
    tarefas: linhas.filter((t) => t.status !== 'adiada').map((t) => paraTela(t, urls)),
    dia: placar(linhas),
    mes: resumoMes.placar,
    mesRestante: resumoMes.restante,
    extrasHoje: (extras ?? []) as ExtraTela[],
    extrasAprovadasMes: resumoMes.extrasAprovadas,
    anoMes,
    mesDias: Object.fromEntries(Object.entries(resumoMes.porDia).map(([d, p]) => [d, p?.percentual ?? null])),
    folgasMes: (folgasMes ?? []).map((f) => f.data),
    bonus: bonusVisivel ? situacaoBonus(niveis, pctMes) : null,
    sequencia,
    evolucao,
    tom: empresa.tom_mensagens,
    liberarContinuasMin: empresa.liberar_continuas_min ?? 60,
    pessoal: await lerPessoal(colaborador, linhas, db),
    vendas,
    soVendas: Boolean(vendas) && linhas.length === 0 && !resumoMes.placar?.total,
  }
}

/** % final do mês passado: do fechamento, se houver; senão o que estiver registrado. */
async function mesPassado(colaboradorId: string, anoMes: string, db: ReturnType<typeof createTarefixAdmin>): Promise<number | null> {
  const ant = mesAnterior(anoMes)
  const { data: fechado } = await db.from('meses_fechados').select('percentual_final').eq('colaborador_id', colaboradorId).eq('ano_mes', ant).maybeSingle()
  if (fechado) return Math.round(Number(fechado.percentual_final))
  const r = await lerMes(colaboradorId, ant, db)
  return r.placar?.percentual ?? null
}


/* ====================================================================== */
/* Dia anterior — a setinha "‹" da aba Hoje                                */
/* Dá para marcar o que esqueceu (conta no dia, o dono vê "marcada depois")*/
/* até o dono fechar o mês.                                                */
/* ====================================================================== */

export type DiaPassado = {
  data: string
  folga: boolean
  tarefas: TarefaTela[]
  dia: Placar | null
  extras: ExtraTela[]
  /** null = dá para marcar o que ficou sem check; texto = por que este dia é só consulta. */
  travado: string | null
}

export const DIAS_PARA_TRAS = 60

/** Dia que o colaborador pode abrir pela setinha (já passou, depois de ele entrar, até 60 dias). */
export function diaPassadoValido(colaborador: Pick<Colaborador, 'criado_em'>, data: string, hoje = hojeSP()): boolean {
  const inicio = agoraSP(new Date(colaborador.criado_em)).data
  return /^\d{4}-\d{2}-\d{2}$/.test(data) && data < hoje && data >= inicio && data >= somarDias(hoje, -DIAS_PARA_TRAS)
}

/** Por que não dá mais para marcar tarefas deste dia passado (null = dá). */
export async function travaDoDiaPassado({ empresa }: Ctx, data: string, folga: boolean, db: ReturnType<typeof createTarefixAdmin> = createTarefixAdmin()): Promise<string | null> {
  if (folga) return 'Foi dia de folga.'
  const anoMes = anoMesDe(data)
  const { data: fechado } = await db.from('meses_fechados').select('id').eq('empresa_id', empresa.id).eq('ano_mes', anoMes).limit(1)
  if (fechado?.length) {
    const mes = mesPorExtenso(anoMes).split(' de ')[0]
    return `O mês de ${mes} já foi fechado: este dia é só para consulta.`
  }
  return null
}

/** Monta um dia passado do colaborador (recebe o contexto já validado). */
export async function montarDiaPassado(ctx: Ctx, data: string): Promise<DiaPassado | null> {
  const { colaborador, empresa } = ctx
  if (!diaPassadoValido(colaborador, data)) return null
  const db = createTarefixAdmin()
  await gerarTarefasDoDia(colaborador, empresa, data, db) // dia nunca aberto: gera uma vez (regras de dia fechado)
  const [linhas, { data: folga }, { data: extras }] = await Promise.all([
    lerDia(colaborador.id, data, db),
    db.from('folgas').select('id').eq('colaborador_id', colaborador.id).eq('data', data).maybeSingle(),
    db.from('extras').select('id, descricao, status').eq('colaborador_id', colaborador.id).eq('data', data).order('criado_em'),
  ])
  const caminhos = linhas.map((t) => t.foto_path).filter((p): p is string => Boolean(p))
  const urls: Record<string, string> = {}
  if (caminhos.length) {
    const { data: assinadas } = await db.storage.from(BUCKET).createSignedUrls(caminhos, 60 * 60)
    for (const a of assinadas ?? []) if (a.path && a.signedUrl) urls[a.path] = a.signedUrl
  }
  return {
    data,
    folga: Boolean(folga),
    dia: placar(linhas),
    extras: (extras ?? []) as ExtraTela[],
    tarefas: linhas.filter((t) => t.status !== 'adiada').map((t) => paraTela(t, urls)),
    travado: await travaDoDiaPassado(ctx, data, Boolean(folga), db),
  }
}
