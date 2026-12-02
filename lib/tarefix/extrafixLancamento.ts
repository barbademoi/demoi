/**
 * EXTRAFIX · lançamento (fuso America/Sao_Paulo, sem horário de verão: -03:00).
 * - Antes da ABERTURA: não vende, só leva pro grupo.
 * - Da ABERTURA até o fim do FECHAMENTO: R$ 97, 1 ano, implantação ao vivo.
 * - Depois: R$ 147, 1 ano, com a gravação da implantação.
 * Regras puras: quem chama decide qual é o "agora" (o real ou o simulado).
 */

export const ABERTURA = new Date('2026-12-06T10:00:00-03:00')
/** Fechamento: segunda, 07/12, às 23h59. Vale até o último segundo desse minuto. */
export const FECHAMENTO = new Date('2026-12-07T23:59:00-03:00')
const FIM_DO_FECHAMENTO = new Date('2026-12-08T00:00:00-03:00')
/** Comprou até segunda, 07/12, às 8h (o minuto inteiro): entra na implantação ao vivo de 07/12. */
const LIMITE_IMPLANTACAO_07 = new Date('2026-12-07T08:01:00-03:00')

export const LINK_GRUPO = 'https://chat.whatsapp.com/LXHvCEmfFDIFbCcEB2LiCe'
export const DIAS_DE_ACESSO = 365

export type Fase = 'antes' | 'aberto' | 'depois'

export function faseDoLancamento(agora: Date): Fase {
  if (agora < ABERTURA) return 'antes'
  if (agora < FIM_DO_FECHAMENTO) return 'aberto'
  return 'depois'
}

/** Preço em centavos (antes da abertura não vende). */
export function precoDaFase(fase: Fase): number | null {
  if (fase === 'antes') return null
  return fase === 'aberto' ? 9700 : 14700
}

/** Compra feita no lançamento (até o fechamento)? */
export function compraNoLancamento(compradoEm: Date): boolean {
  return compradoEm < FIM_DO_FECHAMENTO
}

export type Implantacao = '07/12' | '14/12'

/** Qual implantação ao vivo a compra pega: 07/12 (comprou até 07/12 às 8h) ou 14/12 (com a gravação liberada). */
export function implantacaoDaCompra(compradoEm: Date): Implantacao {
  return compradoEm < LIMITE_IMPLANTACAO_07 ? '07/12' : '14/12'
}

export function textoImplantacao(i: Implantacao): string {
  return i === '07/12'
    ? 'A implantação ao vivo é segunda, 07/12, às 8h30, pelo Meet. O link chega aqui no domingo à noite.'
    : 'A gravação da implantação já está liberada no seu acesso. A próxima sessão ao vivo é segunda, 14/12, às 8h30.'
}

/** Data (AAAA-MM-DD, fuso de SP) do fim do acesso: dia da aprovação + 365 dias. */
export function fimDoAcesso(aprovadoEm: Date): string {
  const sp = new Date(aprovadoEm.getTime() - 3 * 3600_000) // relógio de SP
  const fim = new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate() + DIAS_DE_ACESSO))
  return fim.toISOString().slice(0, 10)
}

/**
 * Lê o ?agora= do teste ("2026-12-06T10:01", com ou sem segundos; sem fuso = SP).
 * Inválido ou vazio = null (usa o relógio de verdade).
 */
export function lerAgora(v: string | null | undefined): Date | null {
  const s = (v ?? '').trim()
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(s)
  if (!m) return null
  const [, dia, h = '00', min = '00', seg = '00', fuso] = m
  const tz = !fuso ? '-03:00' : fuso === 'Z' ? 'Z' : fuso.includes(':') ? fuso : `${fuso.slice(0, 3)}:${fuso.slice(3)}`
  const d = new Date(`${dia}T${h}:${min}:${seg}${tz}`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Reais sem centavos quando redondo: 9700 → "R$ 97". */
export function reaisDeCentavos(c: number): string {
  const r = c / 100
  return Number.isInteger(r) ? `R$ ${r}` : `R$ ${r.toFixed(2).replace('.', ',')}`
}

/** Data e hora de SP, curta: "06/12 às 10:01". */
export function dataHoraSP(d: Date): string {
  const sp = new Date(d.getTime() - 3 * 3600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(sp.getUTCDate())}/${p(sp.getUTCMonth() + 1)} às ${p(sp.getUTCHours())}:${p(sp.getUTCMinutes())}`
}
