/**
 * Em qual app da tela inicial o painel está aberto (só no navegador).
 * No iPhone cada app instalado tem a própria memória: o app "Extrafix" grava
 * a marca na primeira vez que abre (/extrafix/app ou ?app=extrafix) e o app
 * "Tarefix" nunca grava. Assim a inscrição de notificação sai com a marca certa.
 */
const CHAVE = 'tarefix:app'

export function appDoAparelho(): 'extrafix' | null {
  try {
    if (new URLSearchParams(window.location.search).get('app') === 'extrafix') window.localStorage.setItem(CHAVE, 'extrafix')
    return window.localStorage.getItem(CHAVE) === 'extrafix' ? 'extrafix' : null
  } catch {
    return null
  }
}

export function marcarAppExtrafix() {
  try {
    window.localStorage.setItem(CHAVE, 'extrafix')
  } catch {
    /* sem memória: segue */
  }
}

/** Aberto como app (tela inicial), e não numa aba do navegador? */
export function abertoComoApp(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  } catch {
    return false
  }
}
