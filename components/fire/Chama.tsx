/**
 * A chama do Demôi Fire (desenho próprio). A mesma de public/fire/icone.svg,
 * sem o quadrado de fundo, para usar na barra do topo e nos vazios.
 */
export default function Chama({ className = 'h-8 w-8', comFundo = true }: { className?: string; comFundo?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden>
      <defs>
        <radialGradient id="fire-fundo" cx="50%" cy="38%" r="75%">
          <stop offset="0" stopColor="#2A1206" />
          <stop offset="1" stopColor="#0B0705" />
        </radialGradient>
        <linearGradient id="fire-chama" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF3D00" />
          <stop offset="0.55" stopColor="#FF6B1A" />
          <stop offset="1" stopColor="#FFA23A" />
        </linearGradient>
        <linearGradient id="fire-miolo" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FFB547" />
          <stop offset="1" stopColor="#FFE29A" />
        </linearGradient>
      </defs>
      {comFundo && <rect width="512" height="512" rx="112" fill="url(#fire-fundo)" stroke="rgba(255,140,60,0.35)" strokeWidth="8" />}
      <g transform={comFundo ? 'translate(256 259) scale(1.12) translate(-264 -259)' : 'translate(256 259) scale(1.3) translate(-264 -259)'}>
        <path fill="url(#fire-chama)" d="M262 70c10 54-14 92-44 126-30 34-62 68-62 128 0 74 52 124 108 124 64 0 112-50 112-120 0-46-20-80-40-104 2 30-8 52-28 62 8-58-12-120-46-216z" />
        <path fill="url(#fire-miolo)" d="M258 262c4 30-10 48-24 64-14 16-26 32-26 58 0 34 22 58 50 58 30 0 52-24 52-56 0-22-10-38-20-50 0 14-6 24-14 28 2-28-6-62-18-102z" />
      </g>
    </svg>
  )
}
