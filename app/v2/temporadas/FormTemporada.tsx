'use client'

import { useState } from 'react'
import { useFormState, useFormStatus } from 'react-dom'
import Icone from '@/components/bm2/Icone'
import { criarTemporada } from '../acoes3'

const SUGESTOES = ['Desafio de Natal', 'Corrida de Janeiro', 'Quinzena do Ticket', 'Desafio de Carnaval']

function Enviar() {
  const { pending } = useFormStatus()
  return <button type="submit" className="b2-botao w-full" disabled={pending}><Icone nome="trofeu" tamanho={18} />{pending ? 'Criando…' : 'Criar temporada'}</button>
}

export default function FormTemporada({ hoje }: { hoje: string }) {
  const [estado, enviar] = useFormState(criarTemporada, null)
  const [nome, setNome] = useState('')
  const [duracao, setDuracao] = useState('14')
  const [metrica, setMetrica] = useState<'valor' | 'evolucao'>('valor')
  return (
    <form action={enviar} className="space-y-4">
      <div>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Nome</span>
          <input name="nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={50} required className="b2-campo" placeholder="Ex.: Desafio de Natal" />
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SUGESTOES.map((s) => <button key={s} type="button" onClick={() => setNome(s)} className="min-h-[36px] rounded-full border border-b2-borda px-3 text-[13px] text-b2-suave">{s}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Começa em</span>
          <input type="date" name="inicio" defaultValue={hoje} required className="b2-campo" />
        </label>
        <div>
          <span className="mb-1 block text-[13px] font-semibold">Duração</span>
          <input type="hidden" name="duracao" value={duracao} />
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-b2-sup2 p-1" role="radiogroup" aria-label="Duração">
            {[['14', '2 sem'], ['21', '3 sem'], ['28', '4 sem']].map(([v, t]) => (
              <button key={v} type="button" role="radio" aria-checked={duracao === v} onClick={() => setDuracao(v)} className={`min-h-[40px] rounded-lg text-[13px] font-semibold ${duracao === v ? 'bg-b2-sup3' : 'text-b2-suave'}`}>{t}</button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <span className="mb-1 block text-[13px] font-semibold">Quem ganha</span>
        <input type="hidden" name="metrica" value={metrica} />
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Quem ganha">
          {([['valor', 'Quem somar mais', 'O maior valor no período'], ['evolucao', 'Quem mais crescer', 'Contra o próprio ritmo de antes']] as const).map(([v, t, d]) => (
            <button key={v} type="button" role="radio" aria-checked={metrica === v} onClick={() => setMetrica(v)} className={`rounded-xl border px-3 py-2.5 text-left ${metrica === v ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'}`}>
              <span className="block text-[14px] font-semibold">{t}</span>
              <span className="block text-[12px] text-b2-suave">{d}</span>
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold">Prêmio (opcional)</span>
        <input name="premio" maxLength={80} className="b2-campo" placeholder="Ex.: R$ 200 ou uma folga no sábado" />
      </label>
      {estado && <p role={estado.ok ? 'status' : 'alert'} className={`text-[13px] ${estado.ok ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{estado.ok ? estado.msg : estado.erro}</p>}
      <Enviar />
    </form>
  )
}
