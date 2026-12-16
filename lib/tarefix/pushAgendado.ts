import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { diasDoTarefix, extrafixLiberado, ICONE_EXTRAFIX, tarefixLiberado, TOLERANCIA_TAREFIX_DIAS } from '@/lib/tarefix/extrafix'
import { agoraSP, dataCurta, diaFechado, minutosDeHorario, minutosParaFechamento, somarDias } from '@/lib/tarefix/datas'
import { gerarTarefasDoDia, lerDia } from '@/lib/tarefix/tarefasDia'
import { garantirResumoDiario } from '@/lib/tarefix/painelHoje'
import { duracao, janela } from '@/lib/tarefix/prazo'
import { alvosDoDono, donosDaEmpresa, enviar, marcarEnviado, marcarVarios, tiposLigados, type Mensagem } from '@/lib/tarefix/push'
import { diasParaVencer, limparApps, marcaDosApps, mensagemDaUnidade, precoDaUnidade, reaisUnidade, TOLERANCIA_UNIDADE_DIAS, unidadeVencida } from '@/lib/tarefix/unidades'
import { enviarFechamentoVendas, HORA_FECHAMENTO_VENDAS } from '@/lib/tarefix/fechamentoVendas'
import { avisoDaVendaParaDono } from '@/lib/tarefix/avisoVendaDono'
import type { Empresa } from '@/lib/tarefix/tipos'
import { configPessoal, empresaPessoal } from '@/lib/tarefix/meuDia'
import { botoesPara, passeDaTarefa } from '@/lib/tarefix/acaoPush'
import { lerEntregas, proximaReuniao, type Mentorado } from '@/lib/tarefix/mentoria'
import { carregarPlano, escolherLembrete, horaDoLembrete, pendentes, type ConfigPlano } from '@/lib/tarefix/planoVendas'
import { FRASES_MARKETING, dicasDoLembrete, fraseDaVez } from '@/lib/tarefix/frasesVenda'
import { comecamNoDia, textoVespera } from '@/lib/tarefix/repeticao'
import { emParalelo } from '@/lib/tarefix/paralelo'
import { createAdminClient } from '@/lib/supabase/admin'
import { colabsComAviso2, donoComAviso2, mandarAoBarbeiro2, turbo2DaEmpresa, type Turbo2 } from '@/lib/bm2/turboAvisos'
import { aparelhosDaEmpresa, mandarAoDonoPelo2, mapaDonos2, type Aparelho2 } from '@/lib/tarefix/donoPelo2'

/**
 * Rodado a cada ~5 min pelo agendador do Supabase (pg_cron → /tarefix/api/push/tick).
 * Cada aviso tem uma chave única em push_enviados: nunca sai duas vezes.
 *
 *  - inicio:     na hora de começar cada tarefa pendente (tolerância de 10 min)
 *  - fechamento: 30 min antes do fechamento, se houver pendentes (1x por dia)
 *  - resumo:     para o dono, até 1h depois do fechamento (1x por dia)
 *  - plano de vendas: de hora em hora, o próximo serviço a oferecer
 *  - véspera: depois do fechamento, avisa a quinzenal/mensal que começa amanhã
 *    (no Meu dia do dono, no horário do resumo da noite ou às 20h)
 *  - unidade comprada: ao dono, 7 dias e 1 dia antes de vencer, no dia e quando
 *    pausa (depois da tolerância), a partir das 10h
 */

const TOLERANCIA_INICIO_MIN = 10
const JANELA_FECHAMENTO_MIN = 30
const JANELA_RESUMO_MIN = 60
const HORA_MARKETING = 3 // plano de vendas: 4ª hora da janela do lembrete
const JANELA_VESPERA_MIN = 120
const HORA_AVISO_UNIDADE = 10

// Velocidade: barbearias e barbeiros ao mesmo tempo (uma por vez passava de
// 60 s na virada da hora, quando saem os lembretes de venda, e a rodada era
// cortada no meio). O orçamento deixa folga para a faxina e a resposta: o que
// ficar para trás sai na rodada seguinte (5 min), dentro da tolerância.
const LIMITE_EMPRESAS = 6
const LIMITE_PESSOAS = 4
const ORCAMENTO_MS = 45_000

type Db = ReturnType<typeof createTarefixAdmin>
type Inscricao = { id: string; endpoint: string; p256dh: string; auth: string; colaborador_id: string | null; dono_id: string | null; mentorado_id?: string | null; app?: string | null; ultimo_enviado_em?: string | null; ultimo_recebido_em?: string | null }

export type ResultadoTick = { empresas: number; enviados: number; detalhes: string[]; ms?: number; semTempo?: number }

export async function rodarTick(ref: Date = new Date(), db: Db = createTarefixAdmin(), orcamentoMs: number = ORCAMENTO_MS): Promise<ResultadoTick> {
  const inicio = Date.now()
  const estourou = () => Date.now() - inicio > orcamentoMs
  const agora = agoraSP(ref)
  const hoje = agora.data
  const res: ResultadoTick = { empresas: 0, enviados: 0, detalhes: [] }
  // BarberMeta 2.0 com o Turbo ligado: as dicas de venda e o fechamento saem pelo 2.0
  const comTurbo = new Set<string>()
  try {
    const { data: ligs } = await createAdminClient().from('bm2_vendas_ligacao').select('empresa_id').eq('ativo', true)
    for (const l of (ligs ?? []) as { empresa_id: string }[]) comTurbo.add(l.empresa_id)
  } catch (e) {
    console.error('[tarefix tick] turbo do 2.0:', e)
  }

  const [{ data: empresas }, donos2] = await Promise.all([db.from('empresas').select('*'), mapaDonos2()])
  // dono com várias barbearias (principal + unidades): os avisos dele dizem de qual unidade são
  const comUnidades = new Set(((empresas ?? []) as Empresa[]).map((e) => e.matriz_id).filter(Boolean) as string[])
  const CAMPOS = 'id, endpoint, p256dh, auth, colaborador_id, dono_id, mentorado_id, app, ultimo_enviado_em, ultimo_recebido_em'
  const umaEmpresa = async (empresa: Empresa, secoes: Record<string, number>): Promise<void> => {
    // aparelhos do BarberMeta 2.0 dos donos: os avisos de tarefas do dono saem por lá primeiro
    const principalId = empresa.matriz_id ?? empresa.id
    const dono2 = aparelhosDaEmpresa(donos2, principalId)
    if (empresa.unidade_ate && agora.minutosDoDia >= HORA_AVISO_UNIDADE * 60) await avisoVencimentoUnidade(empresa, hoje, db, res, dono2)
    if (unidadeVencida(empresa, hoje)) return // unidade vencida: para até renovar
    // Tarefix anual (só a principal avisa: as unidades seguem a validade dela)
    if (empresa.tarefix_ate && !empresa.matriz_id && agora.minutosDoDia >= HORA_AVISO_UNIDADE * 60) await avisoVencimentoTarefix(empresa, hoje, db, res, dono2)
    // Tarefix vencido (passou a tolerância): os avisos de tarefas param; as vendas seguem se tiver o Extrafix
    const comTarefas = tarefixLiberado(empresa, hoje)
    res.empresas++
    const tipos = tiposLigados(empresa.push_tipos)
    const { data: insc } = await db.from('push_inscricoes').select(CAMPOS).eq('empresa_id', empresa.id)
    const inscricoes = (insc ?? []) as Inscricao[]
    // unidade: os aparelhos do dono estão inscritos na principal
    if (empresa.matriz_id) {
      const { data: doDono } = await db.from('push_inscricoes').select(CAMPOS).eq('empresa_id', empresa.matriz_id).not('dono_id', 'is', null)
      for (const i of (doDono ?? []) as Inscricao[]) if (!inscricoes.some((j) => j.id === i.id)) inscricoes.push(i)
    }
    const unidade = empresa.matriz_id || comUnidades.has(empresa.id) ? empresa.nome : null
    const doDono = <M extends Mensagem>(m: M) => mensagemDaUnidade(m, empresa.id, unidade)
    // Turbo do 2.0: os aparelhos do BarberMeta 2.0 (dono e barbeiros) também recebem
    const t2 = comTurbo.has(empresa.id) && extrafixLiberado(empresa) ? await turbo2DaEmpresa(empresa.id) : null
    if (inscricoes.length === 0 && !t2 && !dono2.length) return
    // aviso ao dono: 2.0 primeiro; se nenhum aparelho do 2.0 recebeu, o app antigo
    const aoDono = async (antigos: Inscricao[], m: Mensagem, aparelhos: Aparelho2[] = dono2): Promise<number> => {
      const n2 = await mandarAoDonoPelo2(aparelhos, m)
      return n2 > 0 ? n2 : enviar(antigos, m, db)
    }
    // cada parte roda sozinha: o erro de uma não pula as outras, e o tempo de cada uma vai para o log
    const medir = async (nome: string, parte: () => Promise<unknown>) => {
      const t0 = Date.now()
      try {
        await parte()
      } catch (e) {
        console.error('[tarefix tick] parte', nome, empresa.id.slice(0, 8), e)
      } finally {
        secoes[nome] = Date.now() - t0
      }
    }

    /* ------- rede de segurança: venda que não chegou no dono (vem primeiro) ------- */
    if (extrafixLiberado(empresa) && inscricoes.some((i) => i.dono_id)) {
      await medir('garantia', async () => {
        const n = await garantirVendasPendentes(empresa.id, inscricoes.filter((i) => i.dono_id), ref, db, doDono)
        if (n) {
          res.enviados += n
          res.detalhes.push(`vendas reenviadas ao dono ${empresa.nome} (${n})`)
        }
      })
    }

    /* ----------------------------- colaboradores ----------------------------- */
    const porColab: Record<string, Inscricao[]> = {}
    for (const i of inscricoes) if (i.colaborador_id) (porColab[i.colaborador_id] ??= []).push(i)
    const idsColab = Object.keys(porColab)

    const parteColaboradores = async () => {
      if (!(comTarefas && idsColab.length && (tipos.inicio || tipos.fechamento))) return
      const [{ data: colabs }, { data: folgas }] = await Promise.all([
        db.from('colaboradores').select('id, empresa_id, nome, token_acesso, ativo, criado_em').in('id', idsColab).eq('ativo', true),
        db.from('folgas').select('colaborador_id').eq('empresa_id', empresa.id).eq('data', hoje),
      ])
      const emFolga = new Set((folgas ?? []).map((f) => f.colaborador_id))

      await emParalelo(colabs ?? [], LIMITE_PESSOAS, async (c) => {
        if (estourou()) return // fica para a rodada seguinte
        // véspera: depois do fechamento (vale também para quem está de folga hoje)
        if (diaFechado(hoje, empresa.horario_fechamento, ref) && -minutosParaFechamento(empresa.horario_fechamento, ref) <= JANELA_VESPERA_MIN) {
          await lembreteVespera(c.id, `vespera:${c.id}`, porColab[c.id], `/tarefix/c/${c.token_acesso}`, hoje, empresa.id, db, res)
        }
        if (emFolga.has(c.id)) return
        await gerarTarefasDoDia(c, empresa, hoje, db)
        const tarefas = await lerDia(c.id, hoje, db)
        const url = `/tarefix/c/${c.token_acesso}`

        if (tipos.inicio && !diaFechado(hoje, empresa.horario_fechamento, ref)) {
          for (const t of tarefas) {
            if (t.status === 'feita' || t.continua || !t.horario_inicio) continue
            const ini = minutosDeHorario(t.horario_inicio)
            if (agora.minutosDoDia < ini || agora.minutosDoDia > ini + TOLERANCIA_INICIO_MIN) continue
            if (!(await marcarEnviado(`inicio:${t.id}`, empresa.id, db))) continue
            const n = await enviar(porColab[c.id], {
              titulo: `Agora: ${t.titulo}`,
              corpo: [janela(t), duracao(t.tempo_estimado_min)].filter(Boolean).join(' · ') || 'Hora de começar.',
              url,
              tag: `inicio-${t.id}`,
              forte: true,
              botoes: botoesPara(t, false),
              passe: passeDaTarefa(t.id),
            }, db)
            res.enviados += n
            res.detalhes.push(`inicio ${c.nome}: ${t.titulo} (${n})`)
          }
        }

        if (tipos.fechamento) {
          const falta = minutosParaFechamento(empresa.horario_fechamento, ref)
          const pendentes = tarefas.filter((t) => t.status !== 'feita').length
          if (falta > 0 && falta <= JANELA_FECHAMENTO_MIN && pendentes > 0 && (await marcarEnviado(`fechamento:${c.id}:${hoje}`, empresa.id, db))) {
            const n = await enviar(porColab[c.id], {
              titulo: `Faltam ${falta} min para fechar`,
              corpo: `Você tem ${pendentes} tarefa${pendentes > 1 ? 's' : ''} pendente${pendentes > 1 ? 's' : ''}. Bora fechar o dia!`,
              url,
              tag: `fechamento-${hoje}`,
            }, db)
            res.enviados += n
            res.detalhes.push(`fechamento ${c.nome} (${n})`)
          }
        }
      }, '[tarefix tick] colaborador')
    }

    /* ---------------------------- plano de vendas ---------------------------- */
    const partePlano = async () => {
      if ((idsColab.length || colabsComAviso2(t2).length) && extrafixLiberado(empresa)) await lembretesPlanoVendas(empresa, porColab, ref, db, res, estourou, t2)
    }

    /* ------------------- fechamento do Extrafix (20h, dono) ------------------- */
    const parteFechamentoVendas = async () => {
      const alguem = inscricoes.some((i) => i.dono_id) || donoComAviso2(t2) || colabsComAviso2(t2).length > 0
      if (!(agora.minutosDoDia >= HORA_FECHAMENTO_VENDAS && agora.minutosDoDia < HORA_FECHAMENTO_VENDAS + TOLERANCIA_INICIO_MIN && extrafixLiberado(empresa) && alguem)) return
      const f = await enviarFechamentoVendas(empresa, { ref, turbo2: t2 }, db)
      if (f.enviado) {
        res.enviados += 2 * (f.aparelhos ?? 1)
        res.detalhes.push(`fechamento do Extrafix ${empresa.nome}`)
      }
    }

    /* --------------------------------- dono --------------------------------- */
    // avisos de tarefa do dono vão para o app Tarefix (os de venda vão para o Extrafix)
    const donos = alvosDoDono(inscricoes.filter((i) => i.dono_id), 'tarefix')

    /* ------------------------------- Mentoria ------------------------------- */
    const parteMentoria = () => lembretesMentoria(empresa, inscricoes, ref, db, res, dono2.length ? aoDono : null)

    /* -------------------------- Meu dia (pessoal) -------------------------- */
    const parteDono = async () => {
      if (comTarefas && (donos.length || dono2.length)) {
        const { data: eus } = await db.from('colaboradores').select('id, empresa_id, nome, criado_em, dono_id, eh_dono').eq('empresa_id', empresa.id).eq('eh_dono', true).eq('ativo', true)
        for (const eu of eus ?? []) {
          const alvo = donos.filter((i) => i.dono_id === eu.dono_id)
          // o Meu dia é de cada dono: no 2.0, só os aparelhos dele
          const meus2 = aparelhosDaEmpresa(donos2, principalId, eu.dono_id)
          if (alvo.length || meus2.length) await lembretesPessoais(eu, empresa, meus2.length ? (m) => aoDono(alvo, m, meus2) : alvo, ref, db, res)
        }
      }
      if (comTarefas && (donos.length || dono2.length) && tipos.resumo && diaFechado(hoje, empresa.horario_fechamento, ref)) {
        const passou = -minutosParaFechamento(empresa.horario_fechamento, ref)
        if (passou >= 0 && passou <= JANELA_RESUMO_MIN) {
          await garantirResumoDiario(empresa)
          const { data: aviso } = await db.from('avisos').select('texto').eq('empresa_id', empresa.id).eq('chave', `fechamento:${hoje}`).maybeSingle()
          if (aviso && (await marcarEnviado(`resumo:${empresa.id}:${hoje}`, empresa.id, db))) {
            const n = await aoDono(donos, doDono({ titulo: `Fechamento ${dataCurta(hoje)}`, corpo: aviso.texto.replace(/^Fechamento \d\d\/\d\d: /, ''), url: '/tarefix/painel', tag: `resumo-${hoje}` }))
            res.enviados += n
            res.detalhes.push(`resumo ${empresa.nome} (${n})`)
          }
        }
      }
    }

    // as partes não dependem uma da outra (cada uma mexe com pessoas e chaves diferentes): rodam juntas
    await Promise.all([
      medir('colaboradores', parteColaboradores),
      medir('plano', partePlano),
      medir('fechamentoVendas', parteFechamentoVendas),
      medir('mentoria', parteMentoria),
      medir('dono', parteDono),
    ])
  }

  // primeiro as barbearias com o Extrafix (a venda avisada ao dono tem pressa)
  const lista = ((empresas ?? []) as Empresa[]).filter((e) => e.ativo !== false) // suspensa fica de fora
  lista.sort((a, b) => Number(extrafixLiberado(b)) - Number(extrafixLiberado(a)))
  const tempos: { id: string; ms: number; partes: Record<string, number> }[] = []
  let semTempo = 0
  await emParalelo(lista, LIMITE_EMPRESAS, async (empresa) => {
    if (estourou()) {
      semTempo++
      return
    }
    const t0 = Date.now()
    const partes: Record<string, number> = {}
    try {
      await umaEmpresa(empresa, partes)
    } finally {
      tempos.push({ id: empresa.id.slice(0, 8), ms: Date.now() - t0, partes })
    }
  }, '[tarefix tick] barbearia')

  // faxina: o registro de enviados só precisa dos últimos dias
  await db.from('push_enviados').delete().lt('enviado_em', `${somarDias(hoje, -3)}T00:00:00Z`)
  await db.from('push_envios').delete().lt('enviado_em', `${somarDias(hoje, -7)}T00:00:00Z`)
  res.ms = Date.now() - inicio
  res.semTempo = semTempo
  // para conferir no log da Vercel quanto a rodada levou e quem pesou
  console.log('[tarefix tick]', JSON.stringify({ ms: res.ms, empresas: res.empresas, enviados: res.enviados, semTempo, lentas: tempos.sort((a, b) => b.ms - a.ms).slice(0, 3) }))
  return res
}

/* ====================================================================== */
/* Véspera: quinzenal/mensal que começa amanhã                            */
/* ====================================================================== */

/** Unidade comprada (anual) perto de vencer: avisa o dono (uma vez por etapa). */
export function textoVencimentoUnidade(nome: string, dias: number, preco: string): { titulo: string; corpo: string } | null {
  const renovar = `Renove por ${preco}/ano em Unidades.`
  if (dias === 7) return { titulo: `${nome} vence em 7 dias`, corpo: `${renovar} A equipe continua usando sem parar.` }
  if (dias === 1) return { titulo: `${nome} vence amanhã`, corpo: renovar }
  if (dias === 0) return { titulo: `${nome} vence hoje`, corpo: `${renovar} Ela ainda funciona por ${TOLERANCIA_UNIDADE_DIAS} dias.` }
  if (dias === -(TOLERANCIA_UNIDADE_DIAS + 1)) return { titulo: `${nome} foi pausada`, corpo: `A equipe não consegue usar até renovar. ${renovar}` }
  return null
}

async function avisoVencimentoUnidade(empresa: Empresa, hoje: string, db: Db, res: ResultadoTick, dono2: Aparelho2[] = []) {
  if (!empresa.matriz_id) return
  const dias = diasParaVencer(empresa, hoje)
  const apps = limparApps(empresa.unidade_apps)
  const texto = dias === null ? null : textoVencimentoUnidade(empresa.nome, dias, reaisUnidade(precoDaUnidade(apps.length ? apps : ['tarefix'])))
  if (!texto || !(await marcarEnviado(`unidade-vence:${empresa.id}:${empresa.unidade_ate}:${dias}`, empresa.id, db))) return
  const marca = marcaDosApps(apps)
  const { inscricoes } = await donosDaEmpresa(empresa.id, db)
  const msg: Mensagem = { ...texto, url: '/tarefix/painel/unidades?renovar=1', tag: `unidade-vence-${empresa.id}`, ...(marca === 'extrafix' ? { icone: ICONE_EXTRAFIX } : {}) }
  const n = (await mandarAoDonoPelo2(dono2, msg)) || (await enviar(alvosDoDono(inscricoes, marca), msg, db))
  res.enviados += n
  res.detalhes.push(`unidade-vence ${empresa.nome} (${dias}d): ${n}`)
}

/** Tarefix (anual) perto de vencer: avisa o dono (uma vez por etapa). */
export function textoVencimentoTarefix(dias: number): { titulo: string; corpo: string } | null {
  const renovar = 'Renove por R$ 47/ano no painel.'
  if (dias === 30) return { titulo: 'Seu Tarefix vence em 30 dias', corpo: `${renovar} Renovando antes, o novo ano soma ao que falta.` }
  if (dias === 7) return { titulo: 'Seu Tarefix vence em 7 dias', corpo: `${renovar} A equipe continua usando sem parar.` }
  if (dias === 1) return { titulo: 'Seu Tarefix vence amanhã', corpo: renovar }
  if (dias === 0) return { titulo: 'Seu Tarefix vence hoje', corpo: `${renovar} Ele ainda funciona por ${TOLERANCIA_TAREFIX_DIAS} dias.` }
  if (dias === -(TOLERANCIA_TAREFIX_DIAS + 1)) return { titulo: 'Seu Tarefix foi pausado', corpo: `As tarefas da equipe param até renovar. ${renovar}` }
  return null
}

async function avisoVencimentoTarefix(empresa: Empresa, hoje: string, db: Db, res: ResultadoTick, dono2: Aparelho2[] = []) {
  const dias = diasDoTarefix(empresa, hoje)
  const texto = dias === null ? null : textoVencimentoTarefix(dias)
  if (!texto || !(await marcarEnviado(`tarefix-vence:${empresa.id}:${empresa.tarefix_ate}:${dias}`, empresa.id, db))) return
  const { inscricoes } = await donosDaEmpresa(empresa.id, db)
  const msg: Mensagem = { ...texto, url: '/tarefix/painel/renovar', tag: `tarefix-vence-${empresa.id}` }
  const n = (await mandarAoDonoPelo2(dono2, msg)) || (await enviar(alvosDoDono(inscricoes, 'tarefix'), msg, db))
  res.enviados += n
  res.detalhes.push(`tarefix-vence ${empresa.nome} (${dias}d): ${n}`)
}

/** Para quem vai: a lista de aparelhos do app antigo ou uma função que já decide (dono com o 2.0). */
type Destino = Inscricao[] | ((m: Mensagem) => Promise<number>)
const mandarPara = (d: Destino, m: Mensagem, db: Db): Promise<number> => (typeof d === 'function' ? d(m) : enviar(d, m, db))

async function lembreteVespera(colaboradorId: string, chave: string, alvo: Destino, url: string, hoje: string, empresaId: string, db: Db, res: ResultadoTick) {
  const amanha = somarDias(hoje, 1)
  const { data: modelos } = await db
    .from('tarefas_modelo')
    .select('titulo, dias_semana, repeticao, prazo_dias, inicio, fim')
    .eq('colaborador_id', colaboradorId)
    .eq('ativo', true)
    .not('repeticao', 'is', null)
  if (!modelos?.length) return
  const { data: folgas } = await db.from('folgas').select('data').eq('colaborador_id', colaboradorId).gte('data', somarDias(hoje, -20)).lte('data', amanha)
  const itens = comecamNoDia(modelos, amanha, new Set((folgas ?? []).map((f) => f.data)))
  if (!itens.length || !(await marcarEnviado(`${chave}:${amanha}`, empresaId, db))) return
  const { titulo, corpo } = textoVespera(itens)
  const n = await mandarPara(alvo, { titulo, corpo, url, tag: `vespera-${amanha}` }, db)
  res.enviados += n
  res.detalhes.push(`véspera ${titulo} (${n})`)
}

/* ====================================================================== */
/* Meu dia: lembretes pessoais do dono                                    */
/* ====================================================================== */

const URL_MEU_DIA = '/tarefix/painel/meu-dia'

async function lembretesPessoais(
  eu: { id: string; empresa_id: string; nome: string; criado_em: string; eh_dono: boolean },
  empresa: Empresa,
  alvo: Destino,
  ref: Date,
  db: Db,
  res: ResultadoTick
) {
  const cfg = configPessoal(empresa)
  const agora = agoraSP(ref)
  const hoje = agora.data
  const m = agora.minutosDoDia
  const emp = empresaPessoal(empresa)
  await gerarTarefasDoDia(eu, emp, hoje, db) // também passa para hoje o que ficou de ontem
  const tarefas = (await lerDia(eu.id, hoje, db)).filter((t) => t.status !== 'adiada')
  const pendentes = tarefas.filter((t) => t.status !== 'feita')

  async function mandar(chave: string, titulo: string, corpo: string, tag: string, tarefa?: { id: string; exige_foto: boolean; continua: boolean }) {
    if (!(await marcarEnviado(chave, empresa.id, db))) return
    const extra = tarefa ? { forte: true, botoes: botoesPara(tarefa, true), passe: passeDaTarefa(tarefa.id) } : {}
    const n = await mandarPara(alvo, { titulo, corpo, url: URL_MEU_DIA, tag, ...extra }, db)
    res.enviados += n
    res.detalhes.push(`meu dia ${eu.nome}: ${titulo} (${n})`)
  }
  const dentro = (inicio: number) => m >= inicio && m < inicio + TOLERANCIA_INICIO_MIN

  for (const t of pendentes) {
    if (t.continua || !t.horario_inicio) continue
    const ini = minutosDeHorario(t.horario_inicio)
    const info = [janela(t), duracao(t.tempo_estimado_min)].filter(Boolean).join(' · ')
    if (cfg.antes_min > 0 && dentro(ini - cfg.antes_min) && m < ini) {
      await mandar(`p-antes:${t.id}`, `Daqui a ${cfg.antes_min} min: ${t.titulo}`, info || 'Prepare-se.', `p-${t.id}`, t)
    }
    if (cfg.na_hora && dentro(ini)) await mandar(`p-hora:${t.id}`, `Agora: ${t.titulo}`, info || 'Hora de fazer.', `p-${t.id}`, t)
    if (cfg.insistente) {
      for (const k of [30, 60]) {
        if (dentro(ini + k)) await mandar(`p-ins${k}:${t.id}`, `Ainda não marcado: ${t.titulo}`, k === 30 ? 'Já fez? Toque em Feito. Se não deu, adie.' : 'Último lembrete. Se não der hoje, adie para amanhã.', `p-${t.id}`, t)
      }
    }
  }

  if (cfg.manha && dentro(minutosDeHorario(cfg.manha)) && tarefas.length) {
    const primeira = pendentes.filter((t) => t.horario_inicio && !t.continua).sort((a, b) => a.horario_inicio!.localeCompare(b.horario_inicio!))[0]
    await mandar(
      `p-manha:${eu.id}:${hoje}`,
      `Bom dia! Hoje: ${tarefas.length} tarefa${tarefas.length > 1 ? 's' : ''}`,
      primeira ? `A primeira é às ${primeira.horario_inicio!.slice(0, 5)}: ${primeira.titulo}.` : 'Abra o Meu dia para ver a lista.',
      `p-manha-${hoje}`
    )
  }

  // véspera: a quinzenal/mensal que começa amanhã, no horário do resumo da noite (ou às 20h)
  if (dentro(minutosDeHorario(cfg.noite || '20:00'))) await lembreteVespera(eu.id, `p-vespera:${eu.id}`, alvo, URL_MEU_DIA, hoje, empresa.id, db, res)

  if (cfg.noite && dentro(minutosDeHorario(cfg.noite)) && tarefas.length) {
    const feitas = tarefas.length - pendentes.length
    const resto = pendentes.slice(0, 2).map((t) => `“${t.titulo}”`).join(' e ')
    await mandar(
      `p-noite:${eu.id}:${hoje}`,
      pendentes.length ? `Hoje: ${feitas} de ${tarefas.length} feitas` : 'Dia 100%! 🔥',
      pendentes.length
        ? `Ficou ${resto}${pendentes.length > 2 ? ` e mais ${pendentes.length - 2}` : ''}. Dá tempo, ou adie para amanhã.`
        : `Fez as ${tarefas.length}. Amanhã tem mais.`,
      `p-noite-${hoje}`
    )
  }
}

/* ====================================================================== */
/* Mentoria: lembretes do mentorado e aviso de atraso para o mentor       */
/* ====================================================================== */

const NOVE_DA_MANHA = 9 * 60

async function lembretesMentoria(empresa: Empresa, inscricoes: Inscricao[], ref: Date, db: Db, res: ResultadoTick, aoDono: ((antigos: Inscricao[], m: Mensagem) => Promise<number>) | null = null) {
  const { data: mentorados } = await db.from('mentorados').select('*').eq('empresa_id', empresa.id).eq('ativo', true)
  if (!mentorados?.length) return
  const agora = agoraSP(ref)
  const hoje = agora.data
  const m = agora.minutosDoDia
  const mentor = alvosDoDono(inscricoes.filter((i) => i.dono_id), 'tarefix')
  const dentro = (inicio: number) => m >= inicio && m < inicio + TOLERANCIA_INICIO_MIN
  const horarioComercial = m >= NOVE_DA_MANHA && m < 21 * 60

  async function mandar(chave: string, alvo: Inscricao[], msg: Parameters<typeof enviar>[1]) {
    if (!alvo.length || !(await marcarEnviado(chave, empresa.id, db))) return
    const n = await enviar(alvo, msg, db)
    res.enviados += n
    res.detalhes.push(`mentoria: ${msg.titulo} (${n})`)
  }

  // cada mentorado é independente: vários ao mesmo tempo
  await emParalelo(mentorados as Mentorado[], LIMITE_PESSOAS, async (mt) => {
    const dele = inscricoes.filter((i) => i.mentorado_id === mt.id)
    const url = `/tarefix/m/${mt.token}`
    const primeiro = mt.nome.split(' ')[0]
    const entregas = await lerEntregas(mt.id, db, ref)
    const abertas = entregas.filter((e) => e.status === 'pendente' || e.status === 'devolvida')

    for (const e of abertas) {
      const hora = e.hora ? minutosDeHorario(e.hora) : null
      if (e.prazo === hoje && e.situacao === 'hoje' && dentro(hora !== null ? Math.max(hora - 120, 0) : NOVE_DA_MANHA)) {
        await mandar(`m-dia:${e.id}`, dele, { titulo: `Hoje é o prazo: ${e.titulo}`, corpo: e.hora ? `Entregar até às ${e.hora}.` : 'Entregue hoje pelo link da mentoria.', url, tag: `m-${e.id}`, forte: true })
      }
    }

    const atrasadas = abertas.filter((x) => x.situacao === 'atrasada')
    // o mentorado só vê as missões de hoje: a cobrança fala só das de hoje que passaram do horário
    const atrasadasHoje = atrasadas.filter((x) => x.prazo === hoje)
    if (atrasadasHoje.length && horarioComercial) {
      await mandar(`m-atr:${mt.id}:${hoje}`, dele, {
        titulo: atrasadasHoje.length > 1 ? `${atrasadasHoje.length} missões passaram do horário` : `Passou do horário: ${atrasadasHoje[0].titulo}`,
        corpo: atrasadasHoje.length > 1 ? atrasadasHoje.slice(0, 3).map((x) => x.titulo).join(' · ') : 'Ainda dá para entregar hoje pelo link da mentoria.',
        url,
        tag: `m-atr-${mt.id}`,
        forte: true,
      })
    }
    if (atrasadas.length && horarioComercial) {
      // mentor: só as que acabaram de atrasar (uma vez por entrega), conferidas numa consulta só
      const recentes = atrasadas.filter((x) => x.prazo >= somarDias(hoje, -2)) // o registro de enviados só guarda 3 dias
      const marcadas = await marcarVarios(recentes.map((x) => `m-adm:${x.id}`), empresa.id, db)
      const novas = recentes.filter((x) => marcadas.has(`m-adm:${x.id}`)).map((x) => x.titulo)
      if (novas.length) {
        await db.from('avisos').upsert(
          { empresa_id: empresa.id, tipo: 'geral', texto: `${primeiro} atrasou: ${novas.join(', ')}`, link: `/tarefix/painel/mentoria/${mt.id}`, chave: `mentoria-atraso:${mt.id}:${hoje}:${novas.length}` },
          { onConflict: 'empresa_id,chave', ignoreDuplicates: true }
        )
        if (mentor.length || aoDono) {
          const avisoMentor: Mensagem = { titulo: `${primeiro} atrasou ${novas.length > 1 ? `${novas.length} missões` : 'uma missão'}`, corpo: novas.slice(0, 3).join(' · '), url: `/tarefix/painel/mentoria/${mt.id}`, tag: `m-adm-${mt.id}` }
          const n = aoDono ? await aoDono(mentor, avisoMentor) : await enviar(mentor, avisoMentor, db)
          res.enviados += n
          res.detalhes.push(`mentoria atraso ${primeiro} (${n})`)
        }
      }
    }

    // reunião: 1 dia antes e 1 hora antes, para os dois
    const r = await proximaReuniao(mt.id, db)
    if (r) {
      const falta = Math.round((new Date(r.quando).getTime() - ref.getTime()) / 60000)
      const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(r.quando))
      for (const [chave, ini, titulo] of [
        [`r-1d:${r.id}`, 24 * 60, `Reunião amanhã: ${quando}`],
        [`r-1h:${r.id}`, 60, 'Reunião em 1 hora'],
      ] as const) {
        if (falta <= ini && falta > ini - TOLERANCIA_INICIO_MIN) {
          await mandar(`${chave}:m`, dele, { titulo, corpo: r.link ? 'Toque para abrir o link da reunião.' : 'Abra o link da mentoria para ver os detalhes.', url: r.link ?? url, tag: `r-${r.id}`, forte: true })
          await mandar(`${chave}:a`, mentor, { titulo: `${titulo} · ${primeiro}`, corpo: r.link ?? 'Sem link cadastrado.', url: `/tarefix/painel/mentoria/${mt.id}`, tag: `r-${r.id}` })
        }
      }
    }
  }, '[tarefix tick] mentorado')
}

/* ====================================================================== */
/* Plano de vendas: de hora em hora, o próximo serviço a oferecer          */
/* ====================================================================== */

async function lembretesPlanoVendas(empresa: Empresa, porColab: Record<string, Inscricao[]>, ref: Date, db: Db, res: ResultadoTick, estourou: () => boolean = () => false, t2: Turbo2 | null = null) {
  const agora = agoraSP(ref)
  const hoje = agora.data
  // quem tem o app de vendas e quem ligou os avisos no link do 2.0
  const alvos = Array.from(new Set([...Object.keys(porColab), ...colabsComAviso2(t2)]))
  if (!alvos.length) return
  // primeiro pelo 2.0 (abre a tela Vender do barbeiro); sem aviso do 2.0, pelo app de vendas
  const mandar = async (colabId: string, marco: string, m: { titulo: string; corpo: string; tag: string }, url: string) => {
    if (await mandarAoBarbeiro2(t2, colabId, 'bm2-dica', marco, m)) return 1
    const lista = porColab[colabId] ?? []
    return lista.length ? enviar(lista, { ...m, url, icone: ICONE_EXTRAFIX }, db) : 0
  }
  const { data: cfgs } = await db.from('plano_vendas_config').select('*').eq('empresa_id', empresa.id).eq('lembrete_ativo', true).in('colaborador_id', alvos)
  const naHora = ((cfgs ?? []) as ConfigPlano[]).map((c) => ({ c, h: horaDoLembrete(c, hoje, agora.minutosDoDia) })).filter((x) => x.h !== null)
  if (!naHora.length) return
  const ids = naHora.map((x) => x.c.colaborador_id)
  const [{ data: colabs }, { data: folgas }] = await Promise.all([
    db.from('colaboradores').select('id, nome, token_acesso').in('id', ids).eq('ativo', true),
    db.from('folgas').select('colaborador_id').eq('empresa_id', empresa.id).eq('data', hoje),
  ])
  const emFolga = new Set((folgas ?? []).map((f) => f.colaborador_id))
  const diaDoMes = Number(hoje.slice(8, 10))
  await emParalelo(naHora, LIMITE_PESSOAS, async ({ c, h }) => {
    if (estourou()) return // fica para a rodada seguinte (a janela de 10 min pega a próxima)
    const colab = (colabs ?? []).find((x) => x.id === c.colaborador_id)
    if (!colab || emFolga.has(colab.id)) return
    const url = `/tarefix/c/${colab.token_acesso}`

    // reforço diário de marketing: uma vez por dia, na 4ª hora da janela (ex.: 12h se começa às 9h)
    if (c.lembrete_marketing !== false && h === HORA_MARKETING && (await marcarEnviado(`pvm:${colab.id}:${hoje}`, empresa.id, db))) {
      const frase = fraseDaVez(FRASES_MARKETING, diaDoMes) as string
      const n = await mandar(colab.id, `mkt-${hoje}`, { titulo: '📣 Marketing do dia', corpo: frase, tag: `pvm-${colab.id}` }, url)
      res.enviados += n
      res.detalhes.push(`marketing ${colab.nome} (${n})`)
    }

    const lista = pendentes(await carregarPlano(colab.id, hoje, db))
    const item = escolherLembrete(lista, h as number)
    if (!item) return
    if (!(await marcarEnviado(`pv:${colab.id}:${hoje}:${h}`, empresa.id, db))) return
    const falta = item.tipo === 'mes' ? ` (faltam ${item.meta - item.feitas} no mês)` : ''
    // dica de venda geral (vale para qualquer extra), alternando com a frase do dono; muda com a hora e o dia
    const frase = fraseDaVez(dicasDoLembrete(item), (h as number) + diaDoMes)
    const n = await mandar(colab.id, `dica-${hoje}-${h}`, {
      titulo: `💈 Ofereça: ${item.titulo}${falta}`,
      corpo: frase || 'Ofereça para o próximo cliente. Vendeu? Marque na hora.',
      tag: `pv-${colab.id}`,
    }, url)
    res.enviados += n
    res.detalhes.push(`plano de vendas ${colab.nome}: ${item.titulo} (${n})`)
  }, '[tarefix tick] plano de vendas')
}

/**
 * Rede de segurança (a cada 5 min): aviso de venda dos últimos 30 min que
 * nenhum aparelho do dono confirmou depois de 1 min vai de novo para TODOS
 * os aparelhos dele. Uma vez por venda.
 */
async function garantirVendasPendentes(empresaId: string, donos: Inscricao[], ref: Date, db: Db, ajustar: (m: Mensagem) => Mensagem = (m) => m): Promise<number> {
  const ids = donos.map((i) => i.id)
  const desde = new Date(ref.getTime() - 30 * 60_000).toISOString()
  const ate = new Date(ref.getTime() - 60_000).toISOString()
  const { data: envios } = await db.from('push_envios').select('tag, recebido_em, enviado_em').in('inscricao_id', ids).like('tag', 'venda-%').gte('enviado_em', desde)
  const porTag = new Map<string, { confirmou: boolean; primeiro: string }>()
  for (const e of envios ?? []) {
    const atual = porTag.get(e.tag) ?? { confirmou: false, primeiro: e.enviado_em }
    porTag.set(e.tag, { confirmou: atual.confirmou || Boolean(e.recebido_em), primeiro: e.enviado_em < atual.primeiro ? e.enviado_em : atual.primeiro })
  }
  let n = 0
  for (const [tag, v] of Array.from(porTag.entries())) {
    if (v.confirmou || v.primeiro > ate) continue
    const id = tag.slice('venda-'.length)
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue // só as vendas com id (as antigas não dá para remontar)
    // só as vendas DESTA empresa (os aparelhos do dono servem a todas as unidades dele)
    const { data: r } = await db.from('plano_vendas_registros').select('id, item_id, colaborador_id').eq('id', id).eq('empresa_id', empresaId).maybeSingle()
    if (!r) continue // desfeita ou de outra unidade
    if (!(await marcarEnviado(`garantia:${tag}`, empresaId, db))) continue
    const msg = await avisoDaVendaParaDono(r, db)
    if (msg) n += await enviar(alvosDoDono(donos, 'extrafix'), ajustar(msg), db) // venda: só o app Extrafix
  }
  return n
}

