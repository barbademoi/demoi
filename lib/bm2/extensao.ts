/**
 * Extensão "BarberMeta: Agenda Serviço" (pasta extensao-agenda-servico).
 *
 * EXTENSAO_AGENDA_LOJA_URL: o link da Chrome Web Store, depois que a loja
 * aprovar. Enquanto estiver vazio, a página de conectar oferece o zip para
 * instalar pelo modo do desenvolvedor.
 */
export const EXTENSAO_AGENDA_VERSAO = '2.0.0'
export const EXTENSAO_AGENDA_ZIP = '/extensao/barbermeta-agenda-servico.zip'

export function linkDaLojaAgenda(): string {
  const u = (process.env.EXTENSAO_AGENDA_LOJA_URL ?? '').trim()
  return /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com|microsoftedge\.microsoft\.com)\//.test(u) ? u : ''
}
