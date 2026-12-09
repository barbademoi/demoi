/** Peças do Modo TV que rodam no navegador (sem node:crypto). */
export const CHAVE_TOKEN_TV = 'bm2-tv-token'

export function codigoEmBlocosCliente(c: string): string {
  return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c
}
