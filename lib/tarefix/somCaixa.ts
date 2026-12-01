/**
 * Som de "caixa registradora" (cha-ching) da venda, sintetizado na hora com a
 * Web Audio (sem arquivo de áudio). Só roda no navegador.
 *
 * Celular só deixa tocar som depois de um toque na tela: chame prepararSom()
 * DENTRO do toque (antes de qualquer await) e tocarCaixa() depois.
 * No iPhone, com a chave do silencioso ligada, o som não toca.
 */

const CHAVE = 'tf-som-venda'
let ctx: AudioContext | null = null
let ultimo = 0

export function somLigado(): boolean {
  try {
    return localStorage.getItem(CHAVE) !== 'off'
  } catch {
    return true
  }
}

export function ligarSom(ligado: boolean) {
  try {
    localStorage.setItem(CHAVE, ligado ? 'on' : 'off')
  } catch {
    /* sem localStorage: fica ligado */
  }
}

/** Cria/destrava o áudio. Precisa ser chamado durante um toque do usuário. */
export function prepararSom(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      ctx = new AC()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** Desenha o cha-ching num contexto (serve também para gravar offline). */
export function desenharCaixa(ac: BaseAudioContext, inicio: number, destino: AudioNode = ac.destination) {
  const mestre = ac.createGain()
  mestre.gain.value = 0.8
  const comp = ac.createDynamicsCompressor()
  mestre.connect(comp)
  comp.connect(destino)

  // "cha": gaveta batendo (ruído curto + baque grave)
  const dur = 0.07
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
  const ruido = ac.createBufferSource()
  ruido.buffer = buf
  const filtro = ac.createBiquadFilter()
  filtro.type = 'bandpass'
  filtro.frequency.value = 3200
  filtro.Q.value = 0.9
  const gR = ac.createGain()
  gR.gain.setValueAtTime(0.5, inicio)
  gR.gain.exponentialRampToValueAtTime(0.001, inicio + dur)
  ruido.connect(filtro).connect(gR).connect(mestre)
  ruido.start(inicio)

  const baque = ac.createOscillator()
  baque.type = 'sine'
  baque.frequency.setValueAtTime(190, inicio)
  baque.frequency.exponentialRampToValueAtTime(70, inicio + 0.09)
  const gB = ac.createGain()
  gB.gain.setValueAtTime(0.45, inicio)
  gB.gain.exponentialRampToValueAtTime(0.001, inicio + 0.1)
  baque.connect(gB).connect(mestre)
  baque.start(inicio)
  baque.stop(inicio + 0.12)

  // "ching": dois toques de sino metálico (parciais fora da série harmônica = brilho de metal)
  const sino = (t: number, base: number, volume: number) => {
    const parciais: [number, number, number][] = [
      [1, 1, 1.1],
      [2.0, 0.45, 0.8],
      [2.76, 0.35, 0.6],
      [5.4, 0.18, 0.35],
    ]
    for (const [razao, g, decai] of parciais) {
      const o = ac.createOscillator()
      o.type = 'sine'
      o.frequency.value = base * razao
      const gg = ac.createGain()
      gg.gain.setValueAtTime(0.0001, t)
      gg.gain.exponentialRampToValueAtTime(volume * g, t + 0.006)
      gg.gain.exponentialRampToValueAtTime(0.0001, t + decai)
      o.connect(gg).connect(mestre)
      o.start(t)
      o.stop(t + decai + 0.05)
    }
  }
  sino(inicio + 0.08, 1568, 0.32) // sol
  sino(inicio + 0.2, 2093, 0.36) // dó agudo
}

/** Toca o cha-ching (ignora repetição em menos de 2,5 s e respeita o "som desligado"). */
export function tocarCaixa() {
  if (!somLigado()) return
  const agora = Date.now()
  if (agora - ultimo < 2500) return
  const ac = prepararSom()
  if (!ac) return
  ultimo = agora
  try {
    desenharCaixa(ac, ac.currentTime + 0.02)
  } catch {
    /* navegador sem suporte: segue sem som */
  }
}
