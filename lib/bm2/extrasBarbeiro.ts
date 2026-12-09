/**
 * BARBERMETA 2.0 · o que a fase 3 acrescenta na tela do barbeiro.
 *
 * Mesma regra da tela: o link é o segredo e TODA regra de privacidade do
 * ranking vale aqui (visibilidade_ranking e modalidade 'sozinho').
 */
import { fatorMesmoPeriodo } from '@/lib/mesmoPeriodo'
import type { TelaBarbeiro } from './barbeiro'
import { compararAnoPassado, segundaDaSemana, type ComparacaoAnoPassado, ELOGIOS_POR_SEMANA, TERMOMETRO_MINIMO } from './fase3Regras'
import { lerSonho, lerTemporadas, temporadaAtual, rankingDaTemporada, lerElogios, jaRespondeuTermometro, lerLoja, saldoDoBarbeiro } from './fase3'
import type { Sonho, ProjecaoSonho } from './sonho'
import type { Temporada } from './temporada'
import type { estadoTemporada } from './temporada'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

export interface ExtrasBarbeiro {
  sonho: (Sonho & { projecao: ProjecaoSonho }) | null
  temporada: {
    t: Temporada
    estado: ReturnType<typeof estadoTemporada>
    eu: { posicao: number | null; valor: number; evolucao: number | null }
    total: number
    /** Só com visibilidade 'completo' (com R$) ou 'posicoes' (sem R$). */
    ranking: { nome: string; posicao: number; valor: number | null; evolucao: number | null; souEu: boolean }[] | null
  } | null
  elogios: {
    recebidos: { de: string; motivo: string; texto: string | null; quando: string }[]
    enviadosSemana: number
    podeEnviar: boolean
  } | null
  termometro: { mostrar: boolean; respondeu: boolean } | null
  anoPassado: (ComparacaoAnoPassado & { mes: number; ano: number }) | null
  loja: { premios: number; saldo: number; maisBarato: number | null } | null
}

export async function carregarExtrasBarbeiro(db: Db, t: TelaBarbeiro): Promise<ExtrasBarbeiro> {
  const { data: eu } = await db.from('barbeiros').select('id, barbearia_id').eq('id', t.barbeiro.id).maybeSingle()
  const vazio: ExtrasBarbeiro = { sonho: null, temporada: null, elogios: null, termometro: null, anoPassado: null, loja: null }
  if (!eu) return vazio
  const barbeariaId = eu.barbearia_id as string
  const [{ data: b }, { data: equipeRaw }] = await Promise.all([
    db.from('barbearias').select('visibilidade_ranking, modalidade, dia_fechamento').eq('id', barbeariaId).maybeSingle(),
    db.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', barbeariaId).eq('ativo', true),
  ])
  const sozinho = b?.modalidade === 'sozinho'
  const visib: 'completo' | 'posicoes' | 'proprio' = sozinho ? 'proprio' : (b?.visibilidade_ranking === 'posicoes' || b?.visibilidade_ranking === 'proprio' ? b.visibilidade_ranking : 'completo')
  const equipe = ((equipeRaw ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .filter((x) => x.tipo !== 'recepcionista')
  const hojeIso = t.calendario.hojeIso
  const semana = segundaDaSemana(hojeIso)
  const desde30 = new Date(Date.now() - 30 * 86_400_000).toISOString()

  const [sonho, temporadas, recebidos, enviados, respondeu, loja, anoPassadoRaw] = await Promise.all([
    lerSonho(db, t.barbeiro.id),
    sozinho || t.barbeiro.recepcao ? Promise.resolve([]) : lerTemporadas(db, barbeariaId, 4),
    equipe.length >= 2 ? lerElogios(db, barbeariaId, desde30, { para: t.barbeiro.id }) : Promise.resolve([]),
    equipe.length >= 2 ? lerElogios(db, barbeariaId, `${semana}T03:00:00.000Z`, { de: t.barbeiro.id }) : Promise.resolve([]),
    equipe.length >= TERMOMETRO_MINIMO ? jaRespondeuTermometro(db, t.barbeiro.id, semana) : Promise.resolve(true),
    t.pontos ? lerLoja(db, barbeariaId) : Promise.resolve([]),
    db.from('lancamentos').select('comissao_acumulada').eq('barbeiro_id', t.barbeiro.id).eq('mes', t.ciclo.mes).eq('ano', t.ciclo.ano - 1).maybeSingle(),
  ])

  // ── Temporada ──
  let temporada: ExtrasBarbeiro['temporada'] = null
  const atual = temporadaAtual(temporadas, hojeIso)
  if (atual && equipe.length >= 2) {
    const r = await rankingDaTemporada(db, barbeariaId, atual, equipe.map((x) => ({ id: x.id, nome: x.nome, foto: x.foto_url })), hojeIso)
    const minha = r.ranking.find((l) => l.id === t.barbeiro.id)
    temporada = {
      t: atual,
      estado: r.estado,
      eu: { posicao: visib === 'proprio' ? null : (minha?.posicao ?? null), valor: minha?.valor ?? 0, evolucao: minha?.evolucao ?? null },
      total: r.ranking.length,
      ranking: visib === 'proprio' ? null : r.ranking.map((l) => ({
        nome: l.nome,
        posicao: l.posicao,
        valor: visib === 'completo' || l.id === t.barbeiro.id ? l.valor : null,
        evolucao: visib === 'completo' || l.id === t.barbeiro.id ? l.evolucao : null,
        souEu: l.id === t.barbeiro.id,
      })),
    }
  }

  // ── Elogios ──
  const nomePor = new Map(equipe.map((x) => [x.id, x.nome]))
  const elogios: ExtrasBarbeiro['elogios'] = equipe.length >= 2
    ? {
        recebidos: recebidos.slice(0, 5).map((e) => ({ de: nomePor.get(e.de) ?? 'Um colega', motivo: e.motivo, texto: e.texto, quando: e.criadoEm })),
        enviadosSemana: enviados.length,
        podeEnviar: enviados.length < ELOGIOS_POR_SEMANA,
      }
    : null

  // ── Ano passado (mesmo mês, mesmo ponto) ──
  const total = t.calendario.dias.length
  const decorridos = t.calendario.indiceHoje >= 0 ? t.calendario.indiceHoje + 1 : total
  const cheio = Number(anoPassadoRaw?.data?.comissao_acumulada) || 0
  const comp = compararAnoPassado(t.valor, cheio, fatorMesmoPeriodo({ decorridosInclusive: decorridos, totalDoCiclo: total }))

  // ── Loja ──
  let lojaResumo: ExtrasBarbeiro['loja'] = null
  if (t.pontos && loja.length > 0) {
    const s = await saldoDoBarbeiro(db, barbeariaId, t.barbeiro.id, b?.dia_fechamento ?? 1)
    lojaResumo = { premios: loja.length, saldo: s.saldo, maisBarato: loja[0]?.pontos ?? null }
  }

  return {
    sonho,
    temporada,
    elogios,
    termometro: equipe.length >= TERMOMETRO_MINIMO ? { mostrar: true, respondeu } : null,
    anoPassado: comp ? { ...comp, mes: t.ciclo.mes, ano: t.ciclo.ano - 1 } : null,
    loja: lojaResumo,
  }
}

/** Colegas para o elogio (sem o próprio e sem recepção). */
export async function colegasParaElogio(db: Db, barbeiroId: string): Promise<{ id: string; nome: string; foto: string | null }[]> {
  const { data: eu } = await db.from('barbeiros').select('barbearia_id').eq('id', barbeiroId).maybeSingle()
  if (!eu) return []
  const { data } = await db.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', eu.barbearia_id).eq('ativo', true).order('nome')
  return ((data ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .filter((x) => x.id !== barbeiroId)
    .map((x) => ({ id: x.id, nome: x.nome, foto: x.foto_url }))
}
