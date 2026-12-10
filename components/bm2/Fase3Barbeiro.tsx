import Link from 'next/link'
import { reais } from '@/lib/bm2/formato'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { ExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import Icone from './Icone'

/** Cartões da fase 3 na tela do barbeiro (sonho e ano passado). */

export function CartaoSonhoBarbeiro({ x, raiz }: { x: ExtrasBarbeiro; raiz: string }) {
  const s = x.sonho
  if (!s) {
    return (
      <Link href={`${raiz}/sonho`} className="b2-cartao flex items-center gap-3 p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="estrela" tamanho={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Qual é o seu sonho?</span>
          <span className="block text-[13px] text-b2-suave">Moto, viagem, reserva… veja em quanto tempo chega lá.</span>
        </span>
        <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
      </Link>
    )
  }
  const p = s.projecao
  return (
    <Link href={`${raiz}/sonho`} className="b2-cartao block p-4" aria-label={`Meta dos sonhos: ${s.titulo}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Meta dos sonhos</p>
          <p className="truncate text-[17px] font-bold">{s.titulo}</p>
        </div>
        <span className="b2-num shrink-0 text-[22px] font-extrabold">{p.pct}%</span>
      </div>
      <div className="mt-2 h-2.5 rounded-full bg-b2-sup3">
        <div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${Math.max(2, p.pct)}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-b2-suave">
        {p.completo
          ? 'Chegou lá! Hora de realizar.'
          : <>Guardado <span className="b2-num text-b2-texto">{reais(s.guardado)}</span> de <span className="b2-num">{reais(s.valorAlvo)}</span>{p.quando ? <> · chega em <strong className="text-b2-texto">{p.quando}</strong></> : ' · defina quanto guarda por mês'}</>}
      </p>
      {s.apoioDono && (
        <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-b2-ouro/10 px-3 py-2 text-[13px]">
          <Icone nome="presente" tamanho={14} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
          <span><strong>Da barbearia:</strong> {s.apoioDono}</span>
        </p>
      )}
    </Link>
  )
}

export function LinhaAnoPassado({ x, rotulo }: { x: ExtrasBarbeiro; rotulo: string }) {
  const a = x.anoPassado
  if (!a) return null
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-ano">
      <h2 id="t-ano" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="calendario" tamanho={18} className="text-b2-ouro-texto" />{capitalizar(nomeMes(a.mes))} do ano passado</h2>
      <p className="mt-1 text-[14px] text-b2-suave">
        Em {nomeMes(a.mes)} de {a.ano} você fechou com <strong className="b2-num text-b2-texto">{reais(a.cheio)}</strong> de {rotulo}.
        {a.pct != null && <> No mesmo ponto do mês eram uns <span className="b2-num">{reais(a.mesmoPonto)}</span>: você está <strong className={`b2-num ${a.pct >= 0 ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{a.pct >= 0 ? '+' : ''}{a.pct}%</strong>.</>}
      </p>
    </section>
  )
}

function capitalizar(x: string) {
  return x.charAt(0).toUpperCase() + x.slice(1)
}
