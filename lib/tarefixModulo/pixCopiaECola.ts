/**
 * Pix "copia e cola" (BR Code estático do Banco Central) com o valor já
 * preenchido. O mesmo texto vira o QR Code. Regras puras, sem banco.
 */

function campo(id: string, valor: string): string {
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`
}

/** Tira acento e o que o padrão não aceita no nome e na cidade. */
function limpar(v: string, max: number): string {
  return v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .\-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max)
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como o BR Code pede. */
export function crc16(texto: string): string {
  let crc = 0xffff
  const bytes = new TextEncoder().encode(texto)
  for (let b = 0; b < bytes.length; b++) {
    crc ^= bytes[b] << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Chave Pix como o banco espera: telefone com +55, CPF/CNPJ só números. */
export function normalizarChave(chave: string): string {
  const c = chave.trim()
  if (c.includes('@')) return c.toLowerCase()
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(c)) return c.toLowerCase() // aleatória
  const d = c.replace(/\D/g, '')
  if (c.startsWith('+')) return `+${d}` // telefone com DDI
  // telefone escrito com parênteses ou espaço: (35) 99824-8211
  if (/[()\s]/.test(c)) return d.length === 12 || d.length === 13 ? `+${d}` : `+55${d}`
  return d // CPF (11) ou CNPJ (14), com ou sem pontos
}

export type DadosPix = { chave: string; nome: string; cidade: string; valorCentavos: number; txid?: string; descricao?: string }

export function pixCopiaECola(d: DadosPix): string {
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', normalizarChave(d.chave)) + (d.descricao ? campo('02', limpar(d.descricao, 40)) : '')
  const txid = (d.txid ?? '***').replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***'
  const semCrc =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    campo('54', (d.valorCentavos / 100).toFixed(2)) +
    campo('58', 'BR') +
    campo('59', limpar(d.nome, 25) || 'RECEBEDOR') +
    campo('60', limpar(d.cidade, 15) || 'BRASIL') +
    campo('62', campo('05', txid)) +
    '6304'
  return semCrc + crc16(semCrc)
}
