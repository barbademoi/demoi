import { reaisCurto, reais } from '@/lib/bm2/formato'

/**
 * Últimos meses lado a lado (barras finas, um eixo só). O mês corrente fica
 * em destaque e é marcado como "até agora", porque ainda não fechou.
 */
export default function Historico({ meses, titulo = 'Últimos meses' }: { meses: { label: string; comissao: number }[]; titulo?: string }) {
  if (meses.length === 0) return null
  const max = Math.max(1, ...meses.map((m) => m.comissao))
  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-[13px] font-semibold text-b2-suave">{titulo}</figcaption>
      <div className="flex h-32 items-end gap-3" role="list">
        {meses.map((m, i) => {
          const atual = i === meses.length - 1
          const h = Math.max(4, (m.comissao / max) * 100)
          return (
            <div key={`${m.label}-${i}`} role="listitem" className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-label={`${m.label}: ${reais(m.comissao)}${atual ? ' (até agora)' : ''}`}>
              <span className="b2-num text-[11px] text-b2-suave">{reaisCurto(m.comissao).replace('R$ ', '')}</span>
              <div
                className={`w-full max-w-[44px] rounded-t-[4px] ${atual ? 'bg-b2-ouro-dado' : 'bg-b2-sup3'}`}
                style={{ height: `${h}%` }}
              />
              <span className={`text-[11px] ${atual ? 'font-semibold text-b2-texto' : 'text-b2-fraco'}`}>{m.label}{atual ? '*' : ''}</span>
            </div>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] text-b2-fraco">* mês atual, até agora</p>
    </figure>
  )
}
