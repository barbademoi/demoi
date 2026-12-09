/**
 * BarberMeta 2.0 · missões do mês e nível do barbeiro.
 *
 * Tudo sai dos números que já existem (lançamentos e metas): nada novo para o
 * dono cadastrar. As contas são puras (testáveis); só `carregarMesesPassados`
 * lê o banco.
 *
 * NÍVEL (últimos 6 meses fechados que tinham meta):
 *   - Novo: menos de 3 meses com meta.
 *   - Sênior: bateu o Bronze em pelo menos 80% dos meses e a média é Prata.
 *   - Pleno: bateu o Bronze em pelo menos metade dos meses.
 *   - Júnior: o resto.
 * Cada mês vale 0 (nada), 1 (Bronze), 2 (Prata) ou 3 (Ouro).
 *
 * Nível e missão são reconhecimento: não mexem em prêmio nem em comissão.
 */
import { situacaoFaixa, NOMES_FAIXA, type NomeFaixa } from './numeros'
import { reais } from './formato'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

// ── Nível ────────────────────────────────────────────────────────────────────

export type Nivel = 'novo' | 'junior' | 'pleno' | 'senior'
export const NOMES_NIVEL: Record<Nivel, string> = { novo: 'Novo', junior: 'Júnior', pleno: 'Pleno', senior: 'Sênior' }

export interface MesPassado {
  mes: number
  ano: number
  valor: number
  faixas: { bronze: number; prata: number; ouro: number } | null
}

export interface ResumoNivel {
  nivel: Nivel
  /** Meses com meta considerados. */
  meses: number
  /** Meses em que bateu pelo menos o Bronze. */
  comBronze: number
  /** Média da faixa (0 a 3). */
  media: number
  /** Faixa de cada mês considerado, do mais antigo para o mais novo. */
  marcas: (NomeFaixa | null)[]
  /** O que falta para o próximo nível, em uma frase. null = já é Sênior. */
  proximo: string | null
}

const PESO: Record<NomeFaixa, number> = { bronze: 1, prata: 2, ouro: 3 }

export function calcularNivel(passados: MesPassado[], janela = 6): ResumoNivel {
  const comMeta = passados
    .filter((m) => m.faixas && (m.faixas.bronze > 0 || m.faixas.prata > 0 || m.faixas.ouro > 0))
    .slice(-janela)
  const marcas = comMeta.map((m) => situacaoFaixa(m.valor, m.faixas).atingida)
  const meses = marcas.length
  const comBronze = marcas.filter(Boolean).length
  const media = meses > 0 ? marcas.reduce((s, f) => s + (f ? PESO[f] : 0), 0) / meses : 0

  if (meses < 3) {
    const faltam = 3 - meses
    return { nivel: 'novo', meses, comBronze, media, marcas, proximo: `Mais ${faltam} ${faltam === 1 ? 'mês' : 'meses'} com meta para ganhar o primeiro nível.` }
  }
  const taxa = comBronze / meses
  if (taxa >= 0.8 && media >= 2) return { nivel: 'senior', meses, comBronze, media, marcas, proximo: null }
  if (taxa >= 0.5) {
    const precisaBronze = Math.max(0, Math.ceil(0.8 * meses) - comBronze)
    return {
      nivel: 'pleno', meses, comBronze, media, marcas,
      proximo: precisaBronze > 0
        ? `Para Sênior: bater a meta em ${precisaBronze} ${precisaBronze === 1 ? 'mês' : 'meses'} a mais, chegando na Prata.`
        : 'Para Sênior: chegar na Prata com mais frequência.',
    }
  }
  const precisa = Math.max(1, Math.ceil(0.5 * meses) - comBronze)
  return {
    nivel: 'junior', meses, comBronze, media, marcas,
    proximo: `Para Pleno: bater o Bronze em ${precisa} ${precisa === 1 ? 'mês' : 'meses'} a mais.`,
  }
}

/** Períodos anteriores ao (mes, ano), do mais antigo para o mais novo. */
export function periodosAnteriores(mes: number, ano: number, n: number): { mes: number; ano: number }[] {
  const out: { mes: number; ano: number }[] = []
  for (let i = n; i >= 1; i--) {
    let m = mes - i
    let a = ano
    while (m <= 0) { m += 12; a -= 1 }
    out.push({ mes: m, ano: a })
  }
  return out
}

/**
 * Valor e faixas de cada barbeiro nos `n` meses antes do atual. Mesmas
 * colunas que o painel usa (comissao_acumulada é o valor da meta).
 */
export async function carregarMesesPassados(db: Db, barbeariaId: string, mes: number, ano: number, n = 6, soBarbeiro?: string): Promise<Map<string, MesPassado[]>> {
  const periodos = periodosAnteriores(mes, ano, n)
  const filtro = periodos.map((p) => `and(mes.eq.${p.mes},ano.eq.${p.ano})`).join(',')
  let qLanc = db.from('lancamentos').select('barbeiro_id, mes, ano, comissao_acumulada').eq('barbearia_id', barbeariaId).or(filtro)
  if (soBarbeiro) qLanc = qLanc.eq('barbeiro_id', soBarbeiro)
  const [{ data: metas }, { data: lanc }] = await Promise.all([
    db.from('metas').select('id, mes, ano').eq('barbearia_id', barbeariaId).or(filtro),
    qLanc,
  ])
  const metaPor = new Map<string, string>()
  for (const m of (metas ?? []) as { id: string; mes: number; ano: number }[]) metaPor.set(`${m.ano}-${m.mes}`, m.id)
  const ids = Array.from(metaPor.values())
  let qMi = ids.length ? db.from('metas_individuais').select('meta_id, barbeiro_id, bronze_comm, prata_comm, ouro_comm').in('meta_id', ids) : null
  if (qMi && soBarbeiro) qMi = qMi.eq('barbeiro_id', soBarbeiro)
  const { data: mi } = qMi ? await qMi : { data: [] }
  const faixaPor = new Map<string, { bronze: number; prata: number; ouro: number }>()
  for (const x of (mi ?? []) as { meta_id: string; barbeiro_id: string; bronze_comm: number; prata_comm: number; ouro_comm: number }[]) {
    faixaPor.set(`${x.meta_id}:${x.barbeiro_id}`, { bronze: Number(x.bronze_comm) || 0, prata: Number(x.prata_comm) || 0, ouro: Number(x.ouro_comm) || 0 })
  }
  const valorPor = new Map<string, number>()
  const barbeiros = new Set<string>()
  for (const l of (lanc ?? []) as { barbeiro_id: string; mes: number; ano: number; comissao_acumulada: number | null }[]) {
    valorPor.set(`${l.ano}-${l.mes}:${l.barbeiro_id}`, Number(l.comissao_acumulada) || 0)
    barbeiros.add(l.barbeiro_id)
  }
  for (const x of (mi ?? []) as { barbeiro_id: string }[]) barbeiros.add(x.barbeiro_id)

  const out = new Map<string, MesPassado[]>()
  barbeiros.forEach((id) => {
    out.set(id, periodos.map((p) => {
      const metaId = metaPor.get(`${p.ano}-${p.mes}`)
      return {
        mes: p.mes,
        ano: p.ano,
        valor: valorPor.get(`${p.ano}-${p.mes}:${id}`) ?? 0,
        faixas: metaId ? faixaPor.get(`${metaId}:${id}`) ?? null : null,
      }
    }))
  })
  return out
}

// ── Missões ──────────────────────────────────────────────────────────────────

export interface Missao {
  id: 'faixa' | 'mes_passado' | 'recorde' | 'sequencia' | 'atendimentos'
  titulo: string
  detalhe: string
  /** 0 a 1. */
  progresso: number
  feita: boolean
}

export interface EntradaMissoes {
  valor: number
  situacao: ReturnType<typeof situacaoFaixa>
  /** Valor no mesmo ponto do mês passado. */
  anterior: number
  /** Totais dos meses fechados anteriores (valor da meta). */
  totaisPassados: number[]
  atendimentos: number
  /** Atendimentos do último mês fechado. */
  atendimentosMesPassado: number | null
  sequencia: number
  rotuloBase: string
}

const p01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))

export function calcularMissoes(e: EntradaMissoes): Missao[] {
  const out: Missao[] = []
  const s = e.situacao

  if (s.temMeta) {
    if (s.proxima) {
      out.push({
        id: 'faixa',
        titulo: `Chegar no ${NOMES_FAIXA[s.proxima.nome]}`,
        detalhe: `Faltam ${reais(s.falta)} de ${e.rotuloBase}`,
        progresso: p01(e.valor / s.proxima.alvo),
        feita: false,
      })
    } else if (s.atingida) {
      out.push({ id: 'faixa', titulo: `Bateu o ${NOMES_FAIXA[s.atingida]}`, detalhe: 'Todas as faixas do mês', progresso: 1, feita: true })
    }
  }

  if (e.anterior > 0) {
    const feita = e.valor > e.anterior
    out.push({
      id: 'mes_passado',
      titulo: 'Passar o mês passado',
      detalhe: feita ? `${reais(e.valor - e.anterior)} à frente do mesmo dia` : `Faltam ${reais(e.anterior - e.valor)} para o mesmo dia do mês passado`,
      progresso: p01(e.valor / e.anterior),
      feita,
    })
  }

  const recorde = Math.max(0, ...e.totaisPassados)
  if (recorde > 0) {
    const feita = e.valor > recorde
    out.push({
      id: 'recorde',
      titulo: feita ? 'Recorde pessoal batido!' : 'Bater o recorde pessoal',
      detalhe: feita ? `Melhor mês até hoje: ${reais(e.valor)}` : `Recorde: ${reais(recorde)} · faltam ${reais(recorde - e.valor)}`,
      progresso: p01(e.valor / recorde),
      feita,
    })
  }

  const alvoSeq = e.sequencia >= 5 ? 10 : 5
  out.push({
    id: 'sequencia',
    titulo: `${alvoSeq} dias seguidos no ritmo`,
    detalhe: e.sequencia > 0 ? `${e.sequencia} de ${alvoSeq} dias` : 'Lançar acima do ritmo da meta, dia após dia',
    progresso: p01(e.sequencia / alvoSeq),
    feita: e.sequencia >= alvoSeq,
  })

  if (e.atendimentosMesPassado && e.atendimentosMesPassado > 0) {
    const feita = e.atendimentos > e.atendimentosMesPassado
    out.push({
      id: 'atendimentos',
      titulo: 'Mais atendimentos que o mês passado',
      detalhe: `${e.atendimentos} de ${e.atendimentosMesPassado + 1}`,
      progresso: p01(e.atendimentos / (e.atendimentosMesPassado + 1)),
      feita,
    })
  }

  return out
}

/** Atalho para as telas: nível + missões de um barbeiro a partir do que a tela já tem. */
export function nivelEMissoes(opts: {
  passados: MesPassado[]
  valor: number
  situacao: ReturnType<typeof situacaoFaixa>
  anterior: number
  atendimentos: number
  atendimentosMesPassado: number | null
  sequencia: number
  rotuloBase: string
}): { nivel: ResumoNivel; missoes: Missao[]; medalhas: Medalha[] } {
  const faixasAtuais = { bronze: 0, prata: 0, ouro: 0 }
  for (const f of opts.situacao.lista) faixasAtuais[f.nome] = f.alvo
  return {
    nivel: calcularNivel(opts.passados),
    medalhas: calcularMedalhas({
      passados: opts.passados,
      atual: { valor: opts.valor, faixas: opts.situacao.temMeta ? faixasAtuais : null, atendimentos: opts.atendimentos, sequencia: opts.sequencia },
    }),
    missoes: calcularMissoes({
      valor: opts.valor,
      situacao: opts.situacao,
      anterior: opts.anterior,
      totaisPassados: opts.passados.map((m) => m.valor),
      atendimentos: opts.atendimentos,
      atendimentosMesPassado: opts.atendimentosMesPassado,
      sequencia: opts.sequencia,
      rotuloBase: opts.rotuloBase,
    }),
  }
}

// ── Medalhas ─────────────────────────────────────────────────────────────────

export interface Medalha {
  id: 'primeira_meta' | 'ouro' | 'tres_seguidos' | 'recorde' | 'sequencia10' | 'cem_atendimentos'
  titulo: string
  detalhe: string
  ganhou: boolean
  icone: 'ok' | 'trofeu' | 'fogo' | 'subiu' | 'relogio' | 'equipe'
}

/**
 * Medalhas dos últimos meses (as que dá para saber com o que já é lançado).
 * `passados`: meses fechados, do mais antigo ao mais novo. `atual`: o mês
 * em curso (ou o mês da retrospectiva). Nada aqui calcula comissão.
 */
export function calcularMedalhas(e: {
  passados: MesPassado[]
  atual: { valor: number; faixas: { bronze: number; prata: number; ouro: number } | null; atendimentos: number; sequencia: number | null } | null
}): Medalha[] {
  const meses = [...e.passados, ...(e.atual ? [{ mes: 0, ano: 0, valor: e.atual.valor, faixas: e.atual.faixas }] : [])]
  const marcas = meses.map((m) => situacaoFaixa(m.valor, m.faixas).atingida)
  const comMeta = marcas.filter(Boolean).length
  const ouros = marcas.filter((f) => f === 'ouro').length

  let seguidos = 0, melhorSeguidos = 0
  for (const f of marcas) {
    seguidos = f ? seguidos + 1 : 0
    melhorSeguidos = Math.max(melhorSeguidos, seguidos)
  }

  // Recorde: algum mês passou todos os anteriores, com pelo menos 2 meses de história antes.
  let recorde = false
  let maior = 0
  let comHistoria = 0
  for (const m of meses) {
    if (comHistoria >= 2 && m.valor > maior && m.valor > 0) recorde = true
    if (m.valor > 0) comHistoria++
    maior = Math.max(maior, m.valor)
  }

  const seq = e.atual?.sequencia ?? 0
  const atend = e.atual?.atendimentos ?? 0

  return [
    { id: 'primeira_meta', icone: 'ok', titulo: 'Primeira meta', ganhou: comMeta > 0, detalhe: comMeta > 0 ? `Meta batida ${comMeta}x` : 'Bata o Bronze uma vez' },
    { id: 'ouro', icone: 'trofeu', titulo: 'Ouro', ganhou: ouros > 0, detalhe: ouros > 0 ? `${ouros}x no Ouro` : 'Chegue no Ouro em um mês' },
    { id: 'tres_seguidos', icone: 'fogo', titulo: '3 meses seguidos', ganhou: melhorSeguidos >= 3, detalhe: melhorSeguidos >= 3 ? `${melhorSeguidos} meses seguidos com meta` : `Agora: ${seguidos} de 3` },
    { id: 'recorde', icone: 'subiu', titulo: 'Recorde pessoal', ganhou: recorde, detalhe: recorde ? 'Passou o próprio melhor mês' : 'Passe o seu melhor mês' },
    { id: 'sequencia10', icone: 'relogio', titulo: '10 dias no ritmo', ganhou: seq >= 10, detalhe: seq >= 10 ? `${seq} dias seguidos` : `${seq} de 10 dias` },
    { id: 'cem_atendimentos', icone: 'equipe', titulo: '100 atendimentos', ganhou: atend >= 100, detalhe: atend >= 100 ? `${atend} no mês` : `${atend} de 100 no mês` },
  ]
}
