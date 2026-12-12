'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import { montarPlanoAgora } from '../gerente/acoes'

export interface MesHistorico {
  mes: number
  ano: number
  rotulo: string
  /** Soma lançada no mês (valor-base); 0 = ainda não lançado. */
  total: number
}

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

/**
 * Primeiro acesso: os últimos meses viram o histórico do gerente. Cada mês
 * abre o Lançar daquele mês (arquivo do sistema, print ou digitado). Com pelo
 * menos um mês, o gerente já monta o plano.
 */
export default function HistoricoInicial({ meses }: { meses: MesHistorico[] }) {
  const router = useRouter()
  const [rodando, comecar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const feitos = meses.filter((m) => m.total > 0).length

  return (
    <section className="b2-cartao p-5" aria-labelledby="t-historico">
      <h2 id="t-historico" className="b2-titulo text-[18px] font-bold">Seu histórico</h2>
      <p className="mt-1 text-[14px] text-b2-suave">
        Suba o relatório do sistema de cada mês. O gerente usa esses números para sugerir as metas, a campanha e acompanhar a equipe.
      </p>
      <ul className="mt-4 space-y-2">
        {meses.map((m) => (
          <li key={`${m.ano}-${m.mes}`} className="flex items-center gap-3 rounded-xl bg-b2-sup2 px-3 py-2.5">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.total > 0 ? 'bg-b2-bom/15 text-b2-bom-texto' : 'bg-b2-sup3 text-b2-fraco'}`} aria-hidden>
              {m.total > 0 ? <Icone nome="ok" tamanho={16} /> : <Icone nome="calendario" tamanho={16} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold first-letter:uppercase">{m.rotulo}</p>
              <p className="text-[12px] text-b2-fraco">{m.total > 0 ? `Lançado: ${reais(m.total)}` : 'Ainda sem números'}</p>
            </div>
            <Link href={`/v2/lancar?mes=${m.mes}&ano=${m.ano}`} className={`${m.total > 0 ? 'b2-botao-2' : 'b2-botao'} !min-h-[40px] !text-[13px]`}>
              {m.total > 0 ? 'Corrigir' : 'Subir relatório'}
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-col items-start gap-2">
        <button
          type="button"
          className={feitos > 0 ? 'b2-botao' : 'b2-botao-2'}
          disabled={rodando || feitos === 0}
          onClick={() => comecar(async () => {
            setErro(null)
            const r = await montarPlanoAgora()
            if (r.ok) router.push('/v2/gerente')
            else setErro(r.erro)
          })}
        >
          <Icone nome="brilho" tamanho={16} />
          {rodando ? 'Montando…' : 'Montar meu plano com o gerente'}
        </button>
        <p className="text-[12px] text-b2-fraco">
          {feitos === 0 ? 'Lance pelo menos um mês para o gerente ter base.' : `${feitos} de ${meses.length} meses lançados. Quanto mais meses, melhor a sugestão.`}
        </p>
        {erro && <p role="alert" className="text-[13px] text-b2-alerta-texto">{erro}</p>}
      </div>
    </section>
  )
}
