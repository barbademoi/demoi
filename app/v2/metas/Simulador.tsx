'use client'

import { useState } from 'react'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais } from '@/lib/bm2/formato'
import Icone from '@/components/bm2/Icone'

/**
 * Simulador "e se": faturamento de agora + (faturamento por dia × dias que
 * faltam). Só faturamento — nunca comissão.
 */
export default function Simulador({
  atual, feitos, restantes, faixas, atendimentos,
}: {
  atual: number
  feitos: number
  restantes: number
  faixas: { nome: NomeFaixa; alvo: number }[]
  atendimentos: number
}) {
  const mediaHoje = feitos > 0 ? atual / feitos : 0
  const topo = faixas[faixas.length - 1]?.alvo ?? 0
  const precisaTopo = restantes > 0 ? Math.max(0, topo - atual) / restantes : 0
  const maxSlider = Math.max(500, Math.ceil((Math.max(mediaHoje, precisaTopo) * 1.6) / 100) * 100)
  const [porDia, setPorDia] = useState(Math.round(mediaHoje / 10) * 10)
  const [dias, setDias] = useState(Math.round(restantes))

  const fecha = atual + porDia * dias
  const bate = [...faixas].reverse().find((f) => fecha >= f.alvo) ?? null
  const proxima = faixas.find((f) => fecha < f.alvo) ?? null
  const ticket = atendimentos > 0 ? atual / atendimentos : 0

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="flex items-baseline justify-between text-[13px]">
          <span className="text-b2-suave">Faturamento por dia de trabalho</span>
          <span className="b2-num text-[17px] font-bold">{reais(porDia)}</span>
        </span>
        <input
          type="range"
          min={0}
          max={maxSlider}
          step={10}
          value={porDia}
          onChange={(e) => setPorDia(Number(e.target.value))}
          className="mt-2 w-full accent-[rgb(var(--b2-ouro))]"
          aria-valuetext={reais(porDia)}
        />
        <span className="mt-1 block text-[12px] leading-snug text-b2-fraco">
          Média até hoje: {reais(mediaHoje)} por dia
          {ticket > 0 && porDia > 0 && <> · ≈ {Math.round(porDia / ticket)} atendimentos por dia com o ticket de {reais(ticket)}</>}
        </span>
      </label>

      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-b2-suave">Dias de trabalho que faltam</span>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Menos um dia" className="b2-botao-2 h-10 !min-h-0 w-10 !px-0" onClick={() => setDias((d) => Math.max(0, d - 1))}>−</button>
          <span className="b2-num w-8 text-center text-[17px] font-bold">{dias}</span>
          <button type="button" aria-label="Mais um dia" className="b2-botao-2 h-10 !min-h-0 w-10 !px-0" onClick={() => setDias((d) => Math.min(31, d + 1))}>+</button>
        </div>
      </div>

      <div className="rounded-xl bg-b2-sup2 p-4">
        <p className="text-[13px] text-b2-suave">O mês fecharia em</p>
        <p className="b2-num text-[30px] font-extrabold leading-tight">{reais(fecha)}</p>
        <p className="mt-1 text-[12px] text-b2-fraco">{reais(atual)} de agora + {reais(porDia)} × {dias} {dias === 1 ? 'dia' : 'dias'}</p>
        {bate ? (
          <p className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-b2-bom-texto">
            <Icone nome="ok" tamanho={16} />Bate o {NOMES_FAIXA[bate.nome]}
          </p>
        ) : (
          <p className="mt-3 text-[14px] text-b2-suave">Ainda não bate nenhuma faixa.</p>
        )}
        {proxima && dias > 0 && (
          <p className="mt-1 text-[13px] text-b2-suave">
            Para o {NOMES_FAIXA[proxima.nome]}: <strong className="b2-num text-b2-ouro-texto">{reais(Math.max(0, proxima.alvo - atual) / dias)}</strong> por dia.
          </p>
        )}
      </div>
    </div>
  )
}
