import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { agoraSP, anoMesDe, dataCurta, diaFechado, fimDoMes, hojeSP, somarDias } from '@/lib/tarefix/datas'
import { resumoVendas, type ItemPlano, type ResumoVenda } from '@/lib/tarefix/planoVendasRegras'
import { gerarTarefasDoDia, placar, type Placar } from '@/lib/tarefix/tarefasDia'
import type { Empresa, TarefaDia } from '@/lib/tarefix/tipos'
import { ordenarPorPrazo } from '@/lib/tarefix/prazo'

/**
 * Dados do painel "Hoje" do dono. NÃO é server action: só deve ser chamado
 * depois de exigirDono(), passando a empresa da sessão (tudo é filtrado por ela).
 */

const BUCKET = 'tarefix-provas'

export type TarefaPainel = Pick<TarefaDia, 'id' | 'titulo' | 'descricao' | 'exige_foto' | 'status' | 'feita_em' | 'motivo_reprovacao' | 'horario_inicio' | 'horario_limite' | 'tempo_estimado_min' | 'continua' | 'peso' | 'autoavaliacao' | 'observacao'> & {
  foto_url: string | null
  checklist: { t: string; f: boolean }[]
  selo: 'mes' | 'quinzena' | null
  prazo_ate: string | null
}

export type CardColaborador = {
  /** Andamento do plano de vendas no dia exibido (vazio = sem plano). */
  vendas: ResumoVenda[]
  id: string
  nome: string
  foto_url: string | null
  funcao: string | null
  folga: boolean
  placar: Placar | null
  tarefas: TarefaPainel[]
}

export type ExtraPainel = {
  id: string
  colaborador_id: string
  colaborador: string
  data: string
  descricao: string
  foto_url: string | null
}

export type PainelHoje = {
  hoje: string // o dia exibido (hoje ou um dia anterior)
  ehHoje: boolean
  fechado: boolean
  horarioFechamento: string
  cards: CardColaborador[]
  extrasPendentes: ExtraPainel[]
}

async function assinar(db: ReturnType<typeof createTarefixAdmin>, caminhos: string[]) {
  const urls: Record<string, string> = {}
  const unicos = Array.from(new Set(caminhos))
  if (unicos.length === 0) return urls
  const { data } = await db.storage.from(BUCKET).createSignedUrls(unicos, 60 * 60)
  for (const a of data ?? []) if (a.path && a.signedUrl) urls[a.path] = a.signedUrl
  return urls
}

/** Dias anteriores que o dono pode consultar pelas setas do painel. */
export const DIAS_PAINEL_PARA_TRAS = 60

export async function carregarPainelHoje(empresa: Empresa, dataPedida?: string): Promise<PainelHoje> {
  const db = createTarefixAdmin()
  const hojeReal = hojeSP()
  // dia exibido: hoje, ou um dia anterior dentro do limite
  const hoje =
    dataPedida && /^\d{4}-\d{2}-\d{2}$/.test(dataPedida) && dataPedida < hojeReal && dataPedida >= somarDias(hojeReal, -DIAS_PAINEL_PARA_TRAS)
      ? dataPedida
      : hojeReal

  const [{ data: colabs }, { data: funcoes }] = await Promise.all([
    db.from('colaboradores').select('id, empresa_id, nome, foto_url, funcao_id, criado_em').eq('empresa_id', empresa.id).eq('ativo', true).eq('eh_dono', false).order('nome'),
    db.from('funcoes').select('id, nome').eq('empresa_id', empresa.id),
  ])
  // num dia anterior, só quem já estava cadastrado naquele dia
  const lista = (colabs ?? []).filter((c) => agoraSP(new Date(c.criado_em)).data <= hoje)
  const nomeFuncao = Object.fromEntries((funcoes ?? []).map((f) => [f.id, f.nome]))

  // Abrir o dia no painel também gera as tarefas (regra: sem cron).
  await Promise.all(lista.map((c) => gerarTarefasDoDia(c, empresa, hoje, db)))

  const ids = lista.map((c) => c.id)
  const [{ data: tarefas }, { data: folgas }, { data: extras }] = await Promise.all([
    ids.length
      ? db.from('tarefas_dia').select('*').eq('empresa_id', empresa.id).eq('data', hoje).in('colaborador_id', ids)
      : Promise.resolve({ data: [] as TarefaDia[] }),
    db.from('folgas').select('colaborador_id').eq('empresa_id', empresa.id).eq('data', hoje),
    db.from('extras').select('id, colaborador_id, data, descricao, foto_path').eq('empresa_id', empresa.id).eq('status', 'pendente').order('criado_em'),
  ])
  // plano de vendas: itens ativos + vendas do mês do dia exibido
  const [{ data: itensPv }, { data: regsPv }] = ids.length
    ? await Promise.all([
        db.from('plano_vendas_itens').select('*').eq('empresa_id', empresa.id).eq('ativo', true).in('colaborador_id', ids),
        db.from('plano_vendas_registros').select('colaborador_id, item_id, data').eq('empresa_id', empresa.id).gte('data', `${anoMesDe(hoje)}-01`).lte('data', fimDoMes(anoMesDe(hoje))),
      ])
    : [{ data: [] }, { data: [] }]

  const urls = await assinar(db, [
    ...((tarefas ?? []) as TarefaDia[]).map((t) => t.foto_path).filter((p): p is string => Boolean(p)),
    ...(extras ?? []).map((x) => x.foto_path).filter((p): p is string => Boolean(p)),
  ])
  const emFolga = new Set((folgas ?? []).map((f) => f.colaborador_id))
  const porColab: Record<string, TarefaDia[]> = {}
  for (const t of ordenarPorPrazo((tarefas ?? []) as TarefaDia[])) (porColab[t.colaborador_id] ??= []).push(t)
  const nomeColab = Object.fromEntries(lista.map((c) => [c.id, c.nome]))

  return {
    hoje,
    ehHoje: hoje === hojeReal,
    fechado: diaFechado(hoje, empresa.horario_fechamento),
    horarioFechamento: empresa.horario_fechamento,
    cards: lista.map((c) => {
      const ts = porColab[c.id] ?? []
      return {
        id: c.id,
        nome: c.nome,
        foto_url: c.foto_url,
        funcao: c.funcao_id ? nomeFuncao[c.funcao_id] ?? null : null,
        folga: emFolga.has(c.id),
        placar: placar(ts),
        vendas: resumoVendas(((itensPv ?? []) as ItemPlano[]).filter((i) => i.colaborador_id === c.id), (regsPv ?? []).filter((r) => r.colaborador_id === c.id), hoje),
        tarefas: ts.map((t) => ({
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
          checklist: Array.isArray(t.checklist) ? t.checklist : [],
          selo: t.selo ?? null,
          prazo_ate: t.prazo_ate ?? null,
        })),
      }
    }),
    extrasPendentes: (extras ?? [])
      .filter((x) => nomeColab[x.colaborador_id]) // só de colaboradores ativos
      .map((x) => ({
        id: x.id,
        colaborador_id: x.colaborador_id,
        colaborador: nomeColab[x.colaborador_id],
        data: x.data,
        descricao: x.descricao,
        foto_url: x.foto_path ? urls[x.foto_path] ?? null : null,
      })),
  }
}

/**
 * Resumo diário "preguiçoso" (sem cron): na primeira abertura do painel depois
 * do fechamento, grava o aviso "Fechamento 12/11: Ana 100%, João 70%".
 * Se hoje ainda não fechou, garante o de ontem (caso ninguém tenha aberto).
 * A chave única impede duplicar.
 */
export async function garantirResumoDiario(empresa: Empresa) {
  const db = createTarefixAdmin()
  const hoje = hojeSP()
  const dia = diaFechado(hoje, empresa.horario_fechamento) ? hoje : somarDias(hoje, -1)
  const chave = `fechamento:${dia}`

  const { data: existe } = await db.from('avisos').select('id').eq('empresa_id', empresa.id).eq('chave', chave).maybeSingle()
  if (existe) return

  const { data: colabs } = await db.from('colaboradores').select('id, empresa_id, nome, criado_em').eq('empresa_id', empresa.id).eq('ativo', true).eq('eh_dono', false).order('nome')
  const lista = colabs ?? []
  if (lista.length === 0) return
  // Garante as tarefas do dia (se ninguém abriu, geramos agora com as regras de dia fechado).
  await Promise.all(lista.map((c) => gerarTarefasDoDia(c, empresa, dia, db)))
  const { data: tarefas } = await db.from('tarefas_dia').select('colaborador_id, status, peso, data, prazo_ate').eq('empresa_id', empresa.id).eq('data', dia)
  const porColab: Record<string, { status: TarefaDia['status']; peso?: number | null; data: string; prazo_ate: string | null }[]> = {}
  for (const t of tarefas ?? []) (porColab[t.colaborador_id] ??= []).push(t)

  const partes = lista
    .map((c) => ({ nome: c.nome.split(' ')[0], p: placar(porColab[c.id] ?? []) }))
    .filter((x) => x.p)
    .map((x) => `${x.nome} ${x.p!.percentual}%`)
  if (partes.length === 0) return

  await db
    .from('avisos')
    .upsert(
      { empresa_id: empresa.id, tipo: 'fechamento_dia', texto: `Fechamento ${dataCurta(dia)}: ${partes.join(', ')}`, link: '/tarefix/painel', chave },
      { onConflict: 'empresa_id,chave', ignoreDuplicates: true }
    )
}

export async function contarAvisosNaoLidos(empresaId: string): Promise<number> {
  const { count } = await createTarefixAdmin().from('avisos').select('*', { count: 'exact', head: true }).eq('empresa_id', empresaId).eq('lido', false)
  return count ?? 0
}
