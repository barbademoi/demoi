import Link from 'next/link'
import type { ResumoPassos } from '@/lib/bm2/passos'
import Icone from './Icone'
import BotaoPasso from './BotaoPasso'

/** Cartão do Hoje: quanto falta para a barbearia ficar pronta e o próximo passo. */
export default function CartaoPrimeirosPassos({ passos, className = '' }: { passos: ResumoPassos | null; className?: string }) {
  if (!passos || passos.oculto || !passos.proximo) return null
  const pct = Math.round((passos.feitos / passos.total) * 100)
  const p = passos.proximo
  return (
    <section className={`b2-cartao b2-brilho overflow-hidden p-4 ${className}`} aria-labelledby="t-passos">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="t-passos" className="flex items-center gap-2 text-[15px] font-bold">
            <Icone nome="foguete" tamanho={18} className="text-b2-ouro-texto" />Primeiros passos
          </h2>
          <p className="text-[13px] text-b2-suave"><span className="b2-num font-semibold text-b2-texto">{passos.feitos} de {passos.total}</span> prontos</p>
        </div>
        <BotaoPasso chave="oculto" rotulo="Esconder" icone="fechar" className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-[12px] font-semibold text-b2-fraco" />
      </div>
      <div className="mt-3 h-2 rounded-full bg-b2-sup3" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Primeiros passos prontos">
        <div className="h-full rounded-full bg-b2-ouro" style={{ width: `${Math.max(6, pct)}%` }} />
      </div>
      <div className="mt-3 rounded-xl bg-b2-sup2 p-3">
        <p className="text-[12px] font-semibold text-b2-suave">Próximo</p>
        <p className="text-[15px] font-semibold">{p.titulo}</p>
        <p className="mt-0.5 text-[13px] text-b2-suave">{p.detalhe}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={p.href} className="b2-botao min-h-[44px]">{p.botao}</Link>
          <Link href="/v2/comecar" className="b2-botao-2">Ver todos</Link>
        </div>
      </div>
    </section>
  )
}
