/**
 * WHATSAPP DO DONO — normalização e validação.
 *
 * Pura, sem rede, sem banco. É a régua única: a tela usa, a server action usa
 * de novo antes de gravar (cliente não é fonte confiável), e o admin usa pra
 * exibir. Um número que passa daqui está guardado sempre no MESMO formato —
 * só dígitos, com DDD, sem o 55 — porque guardar "(11) 98888-7777" num lugar
 * e "11988887777" noutro transforma qualquer busca futura em caça.
 *
 * ── O QUE ESTA RÉGUA PEGA, E O QUE ELA NÃO PEGA ─────────────────────────────
 * Ela garante que o número TEM CARA de celular brasileiro: DDD que existe,
 * nono dígito no lugar, nada de 00000000000. Ela NÃO garante que o número é
 * real nem que é da pessoa — pra isso só mandando um código, o que exige API
 * paga. Quem quiser burlar digita um celular válido de outra pessoa e passa.
 *
 * A régua serve contra erro de digitação e contra lixo apressado, que é a
 * maior parte do problema. Vale saber o limite dela antes de confiar na base.
 */

/**
 * DDDs que existem no Brasil. A lista é fechada de propósito: sem ela,
 * "00" e "99999999999" passariam como DDD 00 e 99, e o 99 até existe.
 * Os buracos são reais — não há DDD 20, 23, 25, 26, 29, 30, 36, 39, 40,
 * 50, 52, 56 a 60, 70, 72, 76, 78, 80 nem 90.
 */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19,
  21, 22, 24, 27, 28,
  31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55,
  61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79,
  81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
])

export type MotivoInvalido =
  | 'vazio'
  | 'curto'
  | 'longo'
  | 'ddd'
  | 'nao-celular'
  | 'repetido'

export type Resultado =
  | { ok: true; numero: string }
  | { ok: false; motivo: MotivoInvalido; recado: string }

const RECADOS: Record<MotivoInvalido, string> = {
  vazio: 'Digite seu WhatsApp com DDD.',
  curto: 'Faltam números. O certo é DDD + 9 dígitos, como 11 98888-7777.',
  longo: 'Tem número demais. O certo é DDD + 9 dígitos, como 11 98888-7777.',
  ddd: 'Esse DDD não existe. Confira os dois primeiros números.',
  'nao-celular': 'Isso parece um telefone fixo. Precisa ser um celular, que começa com 9 depois do DDD.',
  repetido: 'Esse número não parece de verdade.',
}

/**
 * Transforma o que a pessoa digitou em 11 dígitos, ou diz por que não dá.
 *
 * Aceita o que vier: com parênteses, traço, espaço, +55 na frente. O que sai
 * é sempre `DDDNNNNNNNNN`.
 */
export function normalizarWhatsapp(bruto: string | null | undefined): Resultado {
  const digitos = String(bruto ?? '').replace(/\D/g, '')
  if (digitos.length === 0) return { ok: false, motivo: 'vazio', recado: RECADOS.vazio }

  // Tira o código do país. Só quando sobra conta certa: um número que começa
  // com 55 pode ser do DDD 55 (Santa Maria/RS), e cortar ali apagaria o DDD
  // de uma cidade inteira.
  let n = digitos
  if (n.length > 11 && n.startsWith('55')) n = n.slice(2)
  // Alguns teclados mandam 0 na frente (o antigo zero da operadora).
  if (n.length === 12 && n.startsWith('0')) n = n.slice(1)

  if (n.length < 11) return { ok: false, motivo: 'curto', recado: RECADOS.curto }
  if (n.length > 11) return { ok: false, motivo: 'longo', recado: RECADOS.longo }

  const ddd = Number(n.slice(0, 2))
  if (!DDDS.has(ddd)) return { ok: false, motivo: 'ddd', recado: RECADOS.ddd }

  // Celular brasileiro tem 9 dígitos e começa com 9. Fixo tem 8 e começa
  // com 2 a 5 — não serve, porque o recado vai por WhatsApp.
  if (n[2] !== '9') return { ok: false, motivo: 'nao-celular', recado: RECADOS['nao-celular'] }

  // 11999999999, 11911111111: passam em tudo acima e não existem.
  // Olha os 8 dígitos DEPOIS do nono dígito, e não os 9 a partir do DDD: o
  // primeiro deles é sempre o 9, então "911111111" nunca seria "tudo igual" e
  // o 11911111111 escapava.
  if (/^(\d)\1+$/.test(n.slice(3))) return { ok: false, motivo: 'repetido', recado: RECADOS.repetido }

  return { ok: true, numero: n }
}

/** Atalho pra quando só interessa sim ou não. */
export function whatsappValido(bruto: string | null | undefined): boolean {
  return normalizarWhatsapp(bruto).ok
}

/** `11988887777` → `(11) 98888-7777`. Só pra mostrar na tela. */
export function formatarWhatsapp(numero: string | null | undefined): string {
  const n = String(numero ?? '').replace(/\D/g, '')
  if (n.length !== 11) return String(numero ?? '')
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`
}

/** Máscara enquanto a pessoa digita, sem atrapalhar quem apaga. */
export function mascarar(bruto: string): string {
  const n = String(bruto ?? '').replace(/\D/g, '').slice(0, 11)
  if (n.length <= 2) return n
  if (n.length <= 7) return `(${n.slice(0, 2)}) ${n.slice(2)}`
  return `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`
}
