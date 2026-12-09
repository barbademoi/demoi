/**
 * Demôi Fire · em que app esta tela está aberta.
 *
 * No iPhone, cada app da tela de início (BarberMeta, Tarefix, Extrafix, Demôi
 * Fire) tem armazenamento próprio. O Fire abre por /admin/vendas?app=fire (o
 * start_url do manifesto) e guarda uma marca no localStorage dele. Sem essa
 * marca, uma tela aberta "como app" é de outro app: ali o botão de avisos não
 * inscreve, senão o mesmo aviso volta a chegar em todos os apps.
 *
 * Funções puras recebem o que precisam; as de navegador ficam em lib/fire/navegador.
 */

export const MARCA_FIRE = 'fire:app'
export const PARAM_APP_FIRE = 'app'
export const VALOR_APP_FIRE = 'fire'
export const START_URL_FIRE = '/admin/vendas?app=fire'
export const LINK_INSTALAR_FIRE = 'www.barbermeta.com.br/fire'

export type OndeEstou =
  /** dentro do app Demôi Fire (tela de início) */
  | 'fire'
  /** dentro de outro app da tela de início (BarberMeta, Tarefix, Extrafix) */
  | 'outro-app'
  /** iPhone no Safari: precisa instalar o Fire antes */
  | 'safari-ios'
  /** computador ou Android no navegador: dá para ligar direto */
  | 'navegador'

export function ondeEstou(d: { comoApp: boolean; ios: boolean; marca: boolean }): OndeEstou {
  if (d.comoApp) return d.marca ? 'fire' : d.ios ? 'outro-app' : 'navegador'
  return d.ios ? 'safari-ios' : 'navegador'
}

/** A URL veio do ícone do Fire na tela de início? */
export function veioDoAtalhoFire(search: string): boolean {
  try {
    return new URLSearchParams(search).get(PARAM_APP_FIRE) === VALOR_APP_FIRE
  } catch {
    return false
  }
}

/**
 * Para onde voltar depois do login. Só aceita caminhos da Central (nada de
 * site de fora nem //host), o resto vai para o painel de sempre.
 */
export function proximoValido(p: string | null | undefined): string | null {
  if (!p || typeof p !== 'string' || p.length > 300) return null
  if (p.startsWith('//') || p.includes('\\') || /[\r\n]/.test(p)) return null
  // Só estes destinos: a Central de vendas e o Mais do 2.0 (conectar a TV pelo QR).
  const base = ['/admin/vendas', '/v2/mais'].find((b) => p.startsWith(b))
  if (!base) return null
  const resto = p.slice(base.length)
  if (resto && !/^[/?#]/.test(resto)) return null
  return p
}
