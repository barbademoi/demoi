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
    // o app Tarefix acabou de abrir pela tela inicial (começa no painel, sem vir de outra página): não é o Extrafix
    else if (aberturaPelaTelaInicial() && window.location.pathname.startsWith('/tarefix')) window.localStorage.removeItem(CHAVE)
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

/** O app acabou de ser aberto pela tela inicial (e não chegou aqui por um link de dentro dele)? */
export function aberturaPelaTelaInicial(): boolean {
  return abertoComoApp() && !document.referrer
}

/** Aberto como app (tela inicial), e não numa aba do navegador? */
export function abertoComoApp(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  } catch {
    return false
  }
}
