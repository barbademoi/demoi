/**
 * EXTRAFIX · CONFIG ÚNICA DO LANÇAMENTO (datas e preço).
 * Usada pela página de compra, pela calculadora, pelo popup, pelo checkout e
 * pelas mensagens. Horário de Brasília (America/Sao_Paulo, -03:00).
 *
 * - Antes da ABERTURA: não vende, só leva pro grupo.
 * - Da ABERTURA até o fim do FECHAMENTO: R$ 67, acesso de 1 ano.
 * - Depois do FECHAMENTO: R$ 97, sem prazo.
 * - Implantação ao vivo (uma só): segunda, 07/12, às 8h30, pelo Google Meet,
 *   para quem fez o pedido antes do LIMITE_AO_VIVO. Depois disso, gravação.
 */
export const LANCAMENTO = {
  abertura: '2026-12-05T18:00:00-03:00',
  limiteAoVivo: '2026-12-07T08:00:00-03:00',
  /** "Até segunda, 23h59": vale até o último segundo desse minuto. */
  fechamento: '2026-12-07T23:59:00-03:00',
  aoVivo: '2026-12-07T08:30:00-03:00',
  precoLancamentoCentavos: 6700,
  precoDepoisCentavos: 9700,
  grupo: 'https://chat.whatsapp.com/LXHvCEmfFDIFbCcEB2LiCe',
  pagina: 'https://barbermeta.com.br/extrafix/comprar',
  suporte: '(35) 99824-8211',
  diasDeAcesso: 365,
  diasDeGarantia: 30,
  limiteEquipe: 10,
} as const

export const ABERTURA = new Date(LANCAMENTO.abertura)
export const LIMITE_AO_VIVO = new Date(LANCAMENTO.limiteAoVivo)
export const FECHAMENTO = new Date(LANCAMENTO.fechamento)
const FIM_DO_FECHAMENTO = new Date(FECHAMENTO.getTime() + 60_000)

export const LINK_GRUPO = LANCAMENTO.grupo
export const DIAS_DE_ACESSO = LANCAMENTO.diasDeAcesso

export type Fase = 'antes' | 'aberto' | 'depois'

export function faseDoLancamento(agora: Date): Fase {
  if (agora < ABERTURA) return 'antes'
  if (agora < FIM_DO_FECHAMENTO) return 'aberto'
  return 'depois'
}

/** Para o popup: aberto ainda com ao vivo, ou já nas últimas horas (depois das 8h de segunda). */
export type Momento = 'antes' | 'aberto-ao-vivo' | 'ultimas-horas' | 'depois'
export function momentoDoLancamento(agora: Date): Momento {
  const f = faseDoLancamento(agora)
  if (f !== 'aberto') return f
  return agora < LIMITE_AO_VIVO ? 'aberto-ao-vivo' : 'ultimas-horas'
}

/** Preço em centavos (antes da abertura não vende). */
export function precoDaFase(fase: Fase): number | null {
  if (fase === 'antes') return null
  return fase === 'aberto' ? LANCAMENTO.precoLancamentoCentavos : LANCAMENTO.precoDepoisCentavos
}

/** Compra feita no lançamento (até o fechamento)? */
export function compraNoLancamento(compradoEm: Date): boolean {
  return compradoEm < FIM_DO_FECHAMENTO
}

/** ao-vivo: pedido antes das 8h de 07/12 · gravacao: depois. ('07/12' e '14/12' = nomes antigos) */
export type Implantacao = 'ao-vivo' | 'gravacao'

export function implantacaoDaCompra(compradoEm: Date): Implantacao {
  return compradoEm < LIMITE_AO_VIVO ? 'ao-vivo' : 'gravacao'
}

export function implantacaoSalva(v: string | null | undefined, compradoEm: Date): Implantacao {
  if (v === 'ao-vivo' || v === '07/12') return 'ao-vivo'
  if (v === 'gravacao' || v === '14/12') return 'gravacao'
  return implantacaoDaCompra(compradoEm)
}

/** Data (AAAA-MM-DD, fuso de SP) de `aprovadoEm` + N dias. */
export function diasDepois(aprovadoEm: Date, dias: number): string {
  const sp = new Date(aprovadoEm.getTime() - 3 * 3600_000) // relógio de SP
  const fim = new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate() + dias))
  return fim.toISOString().slice(0, 10)
}

/** Fim do acesso: dia da aprovação + 365 dias. */
export function fimDoAcesso(aprovadoEm: Date): string {
  return diasDepois(aprovadoEm, LANCAMENTO.diasDeAcesso)
}

/** Fim da garantia: dia da aprovação + 30 dias. */
export function fimDaGarantia(aprovadoEm: Date): string {
  return diasDepois(aprovadoEm, LANCAMENTO.diasDeGarantia)
}

/**
 * Lê o ?agora= do teste ("2026-12-05T20:00:00-03:00", "2026-12-06T10:01", com
 * ou sem segundos; sem fuso = SP). Inválido ou vazio = null (relógio de verdade).
 */
export function lerAgora(v: string | null | undefined): Date | null {
  // "+03:00" na URL pode chegar como " 03:00": só o espaço antes do fuso vira "+"
  const s = (v ?? '').trim().replace(/(\d{2}:\d{2}(?::\d{2})?) (\d{2}:?\d{2})$/, '$1+$2')
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s)
  if (!m) return null
  const [, dia, h = '00', min = '00', seg = '00', fuso] = m
  const tz = !fuso ? '-03:00' : fuso === 'Z' ? 'Z' : fuso.includes(':') ? fuso : `${fuso.slice(0, 3)}:${fuso.slice(3)}`
  const d = new Date(`${dia}T${h}:${min}:${seg}${tz}`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Reais sem centavos quando redondo: 6700 → "R$ 67". */
export function reaisDeCentavos(c: number): string {
  const r = c / 100
  return Number.isInteger(r) ? `R$ ${r}` : `R$ ${r.toFixed(2).replace('.', ',')}`
}

export const PRECO_LANCAMENTO = reaisDeCentavos(LANCAMENTO.precoLancamentoCentavos)
export const PRECO_DEPOIS = reaisDeCentavos(LANCAMENTO.precoDepoisCentavos)

const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const p2 = (n: number) => String(n).padStart(2, '0')
const relogioSP = (d: Date) => new Date(d.getTime() - 3 * 3600_000)

/** "sábado, 05/12, às 18h" · "segunda, 07/12, às 23h59" */
export function quandoTexto(iso: string | Date): string {
  const sp = relogioSP(typeof iso === 'string' ? new Date(iso) : iso)
  const h = sp.getUTCHours()
  const m = sp.getUTCMinutes()
  return `${SEMANA[sp.getUTCDay()]}, ${p2(sp.getUTCDate())}/${p2(sp.getUTCMonth() + 1)}, às ${h}h${m ? p2(m) : ''}`
}

/** "05/12, às 18h" (sem o dia da semana) */
export function diaHoraTexto(iso: string | Date): string {
  return quandoTexto(iso).split(', ').slice(1).join(', ')
}

/** "sábado" (dia da semana) */
export function diaDaSemanaTexto(iso: string | Date): string {
  return quandoTexto(iso).split(', ')[0]
}

/** Data e hora de SP, curta: "06/12 às 10:01". */
export function dataHoraSP(d: Date): string {
  const sp = relogioSP(d)
  return `${p2(sp.getUTCDate())}/${p2(sp.getUTCMonth() + 1)} às ${p2(sp.getUTCHours())}:${p2(sp.getUTCMinutes())}`
}

/** Fim da chamada ao vivo da implantação (8h30 + 2h). */
export const FIM_DA_LIVE = new Date(new Date(LANCAMENTO.aoVivo).getTime() + 2 * 3600_000)

/** A chamada ao vivo já acabou? (depois dela, quem era do ao vivo também fica com a aula) */
export function aoVivoJaFoi(agora: Date = new Date()): boolean {
  return agora >= FIM_DA_LIVE
}

/**
 * A aula de como usar (vídeo do YouTube, dentro do app, em Vendas → aula) ficou
 * prometida até a manhã de terça, 08/12. O link o admin cola em Acessos.
 */
export const AULA_ATE = new Date('2026-12-08T12:00:00-03:00')

/** "até amanhã (terça, 08/12) de manhã" · "ainda hoje de manhã" · "em breve" */
export function prazoDaAula(agora: Date = new Date()): string {
  if (agora >= AULA_ATE) return 'em breve'
  const dia = (d: Date) => relogioSP(d).toISOString().slice(0, 10)
  const hoje = dia(agora)
  const diaDaAula = dia(AULA_ATE)
  if (hoje === diaDaAula) return 'ainda hoje de manhã'
  const vespera = dia(new Date(AULA_ATE.getTime() - 24 * 3600_000))
  return hoje === vespera ? 'até amanhã (terça, 08/12) de manhã' : 'até terça, 08/12, de manhã'
}
