import type { SituacaoFaixa, NomeFaixa } from '@/lib/bm2/numeros'

const COR_MARCA: Record<NomeFaixa, string> = {
  bronze: 'rgb(var(--b2-bronze))',
  prata: 'rgb(var(--b2-prata))',
  ouro: 'rgb(var(--b2-ouro-faixa))',
}

/**
 * Anel da meta: quanto do caminho até a faixa mais alta já foi feito, com um
 * pontinho em cada faixa. O texto do meio vem de fora (children).
 */
export default function Anel({ valor, situacao, tamanho = 168, children }: { valor: number; situacao: SituacaoFaixa; tamanho?: number; children?: React.ReactNode }) {
  const traco = 12
  const r = (tamanho - traco) / 2 - 4
  const c = 2 * Math.PI * r
  const max = situacao.topo ? Math.max(situacao.topo.alvo, valor) : 1
  const frac = situacao.topo ? Math.min(1, valor / max) : 0
  const centro = tamanho / 2
  return (
    <div className="relative" style={{ width: tamanho, height: tamanho }}>
      <svg width={tamanho} height={tamanho} viewBox={`0 0 ${tamanho} ${tamanho}`} aria-hidden>
        <circle cx={centro} cy={centro} r={r} fill="none" stroke="rgb(var(--b2-sup3))" strokeWidth={traco} />
        {frac > 0 && (
          <circle
            cx={centro}
            cy={centro}
            r={r}
            fill="none"
            stroke="rgb(var(--b2-ouro-dado))"
            strokeWidth={traco}
            strokeLinecap="round"
            strokeDasharray={`${Math.max(0.001, frac * c)} ${c}`}
            transform={`rotate(-90 ${centro} ${centro})`}
          />
        )}
        {situacao.lista.map((f) => {
          const a = (Math.min(1, f.alvo / max) * 360 - 90) * (Math.PI / 180)
          const x = centro + r * Math.cos(a)
          const y = centro + r * Math.sin(a)
          return (
            <circle key={f.nome} cx={x} cy={y} r={5} fill={COR_MARCA[f.nome]} stroke="rgb(var(--b2-sup))" strokeWidth={2} />
          )
        })}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}
