'use client'

import { ChipsDias, Rotulo } from '@/components/tarefix/ui'
import { NOMES_DIAS_CURTOS, dataCurta, diaDaSemana, somarDias } from '@/lib/tarefix/datas'
import { PRAZO_MAXIMO, prazoMaximo, proximasDatas, textoPosicao, type Repeticao, type TipoRepeticao } from '@/lib/tarefix/repeticao'

/**
 * "Repetir" do editor de tarefas: toda semana, a cada 2 semanas, todo mês
 * por dia (5; 1 e 15; último) ou por semana (1ª segunda, última sexta), e o
 * prazo para fazer. Fora do semanal, os dias da semana viram "dias de
 * trabalho" (para onde a tarefa anda se cair num dia sem expediente).
 */
export type ValorRepeticao = { repeticao: Repeticao; dias_semana: number[]; prazo_dias: number }

const SEG_A_SAB = [1, 2, 3, 4, 5, 6]
const PRAZOS = [
  { valor: 0, rotulo: 'Só no dia' },
  { valor: 2, rotulo: '3 dias' },
  { valor: 4, rotulo: '5 dias' },
  { valor: PRAZO_MAXIMO, rotulo: '7 dias' },
]
const TIPOS: { tipo: TipoRepeticao; titulo: string; exemplo: string }[] = [
  { tipo: 'semanal', titulo: 'Toda semana', exemplo: 'nos dias marcados' },
  { tipo: 'quinzenal', titulo: 'A cada 2 semanas', exemplo: 'terça sim, terça não' },
  { tipo: 'mensal_dia', titulo: 'Todo mês, por dia', exemplo: 'dia 5 · dias 1 e 15' },
  { tipo: 'mensal_posicao', titulo: 'Todo mês, por semana', exemplo: '1ª segunda · última sexta' },
]
const SEMANAS = [
  { valor: 1, rotulo: '1ª' },
  { valor: 2, rotulo: '2ª' },
  { valor: 3, rotulo: '3ª' },
  { valor: 4, rotulo: '4ª' },
  { valor: -1, rotulo: 'Última' },
]

const botao = (ativo: boolean) =>
  `min-h-[44px] rounded-xl border px-2 text-sm font-bold transition ${ativo ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda bg-tf-card text-tf-suave'}`

/** Valor inicial ao trocar o tipo. */
function trocarTipo(v: ValorRepeticao, tipo: TipoRepeticao, hoje: string): ValorRepeticao {
  const eraMensal = v.repeticao.tipo === 'mensal_dia' || v.repeticao.tipo === 'mensal_posicao'
  const dow = diaDaSemana(hoje) || 1
  const prazoPadrao = (r: Repeticao, dias: number[]) => Math.min(2, prazoMaximo(r, dias))
  if (tipo === 'semanal') return { repeticao: { tipo }, dias_semana: eraMensal || !v.dias_semana.length ? SEG_A_SAB : v.dias_semana, prazo_dias: 0 }
  if (tipo === 'quinzenal') {
    const r: Repeticao = { tipo, base: hoje }
    const dias = eraMensal || v.dias_semana.length > 2 || !v.dias_semana.length ? [dow] : v.dias_semana
    return { repeticao: r, dias_semana: dias, prazo_dias: prazoPadrao(r, dias) }
  }
  const dias = eraMensal ? v.dias_semana : SEG_A_SAB
  const r: Repeticao = tipo === 'mensal_dia' ? { tipo, dias: [1] } : { tipo, semana: 1, dia: 1 }
  return { repeticao: r, dias_semana: dias, prazo_dias: prazoPadrao(r, dias) }
}

function DiasDoMes({ dias, aoMudar }: { dias: number[]; aoMudar: (d: number[]) => void }) {
  const alternar = (n: number) => aoMudar(dias.includes(n) ? dias.filter((x) => x !== n) : [...dias, n])
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Dias do mês">
        {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
          <button key={n} type="button" aria-pressed={dias.includes(n)} onClick={() => alternar(n)} className={`${botao(dias.includes(n))} !min-h-[40px] !px-0`}>
            {n}
          </button>
        ))}
        <button type="button" aria-pressed={dias.includes(-1)} onClick={() => alternar(-1)} className={`${botao(dias.includes(-1))} col-span-4 !min-h-[40px]`}>
          Último dia
        </button>
      </div>
      {dias.some((d) => d > 28) && <p className="mt-1 text-sm text-tf-suave">Em mês mais curto, o dia {dias.filter((d) => d > 28).join(' e ')} cai no último dia.</p>}
    </div>
  )
}

export function CampoRepeticao({ valor, aoMudar, hoje }: { valor: ValorRepeticao; aoMudar: (v: ValorRepeticao) => void; hoje: string }) {
  const r = valor.repeticao
  const maximo = prazoMaximo(r, valor.dias_semana)
  const mudar = (parcial: Partial<ValorRepeticao>) => {
    const novo = { ...valor, ...parcial }
    aoMudar({ ...novo, prazo_dias: Math.min(novo.prazo_dias, prazoMaximo(novo.repeticao, novo.dias_semana)) })
  }
  const proximas = proximasDatas({ ...valor, repeticao: r }, hoje, 3)
  const posicaoFora = r.tipo === 'mensal_posicao' && !valor.dias_semana.includes(r.dia)

  return (
    <div className="space-y-4">
      <div>
        <Rotulo
          dica={<p>Toda semana é o de sempre. Nas outras, a tarefa aparece no dia da regra; se cair num dia sem expediente (fora dos dias de trabalho ou na folga), passa para o próximo dia de trabalho.</p>}
          exemplo={<>“Afiar as navalhas” a cada 2 semanas; “Inventário” todo dia 1; “Limpeza das cadeiras” na última sexta.</>}
        >
          Repetir
        </Rotulo>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Repetir">
          {TIPOS.map((t) => {
            const ativo = r.tipo === t.tipo
            return (
              <button
                key={t.tipo}
                type="button"
                role="radio"
                aria-checked={ativo}
                onClick={() => !ativo && aoMudar(trocarTipo(valor, t.tipo, hoje))}
                className={`flex min-h-[60px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition ${ativo ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda bg-tf-card'}`}
              >
                <span className="text-sm font-extrabold leading-tight">{t.titulo}</span>
                <span className={`text-xs ${ativo ? 'text-white/85' : 'text-tf-suave'}`}>{t.exemplo}</span>
              </button>
            )
          })}
        </div>
      </div>

      {(r.tipo === 'semanal' || r.tipo === 'quinzenal') && (
        <div>
          <span className="tf-rotulo">Dias da semana</span>
          <ChipsDias valor={valor.dias_semana} aoMudar={(v) => mudar({ dias_semana: v })} />
        </div>
      )}

      {r.tipo === 'mensal_dia' && (
        <div>
          <span className="tf-rotulo">Dias do mês</span>
          <DiasDoMes dias={r.dias} aoMudar={(dias) => mudar({ repeticao: { ...r, dias } })} />
        </div>
      )}

      {r.tipo === 'mensal_posicao' && (
        <div className="space-y-2">
          <span className="tf-rotulo">Qual semana do mês</span>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Semana do mês">
            {SEMANAS.map((s) => (
              <button key={s.valor} type="button" role="radio" aria-checked={r.semana === s.valor} onClick={() => mudar({ repeticao: { ...r, semana: s.valor } })} className={botao(r.semana === s.valor)}>
                {s.rotulo}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label="Dia da semana">
            {NOMES_DIAS_CURTOS.map((nome, i) => (
              <button key={nome} type="button" role="radio" aria-checked={r.dia === i} onClick={() => mudar({ repeticao: { ...r, dia: i } })} className={`${botao(r.dia === i)} !px-0`}>
                {nome}
              </button>
            ))}
          </div>
          <p className="text-sm font-bold">Todo mês, {textoPosicao(r.semana, r.dia)}</p>
        </div>
      )}

      {(r.tipo === 'mensal_dia' || r.tipo === 'mensal_posicao') && (
        <div>
          <span className="tf-rotulo">Dias de trabalho</span>
          <ChipsDias valor={valor.dias_semana} aoMudar={(v) => mudar({ dias_semana: v })} />
          <p className="mt-1 text-sm text-tf-suave">Se a data cair fora desses dias ou na folga, a tarefa passa para o próximo dia de trabalho.</p>
          {posicaoFora && <p className="mt-1 text-sm font-bold text-tf-texto">Marque {NOMES_DIAS_CURTOS[r.dia]} nos dias de trabalho.</p>}
        </div>
      )}

      {r.tipo === 'quinzenal' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-tf-marca-clara px-3 py-2">
          <p className="text-sm text-tf-marca-texto">
            <b>Próximas:</b> {proximas.length ? proximas.map((d) => `${NOMES_DIAS_CURTOS[diaDaSemana(d)].toLowerCase()} ${dataCurta(d)}`).join(', ') : 'escolha um dia'}
          </p>
          <button type="button" className="min-h-[40px] text-sm font-extrabold text-tf-marca-texto underline" onClick={() => mudar({ repeticao: { ...r, base: somarDias(r.base, 7) } })}>
            Começar na outra semana
          </button>
        </div>
      )}

      {(r.tipo === 'mensal_dia' || r.tipo === 'mensal_posicao') && proximas.length > 0 && (
        <p className="rounded-xl bg-tf-marca-clara px-3 py-2 text-sm text-tf-marca-texto">
          <b>Próximas:</b> {proximas.map((d) => `${NOMES_DIAS_CURTOS[diaDaSemana(d)].toLowerCase()} ${dataCurta(d)}`).join(', ')}
        </p>
      )}

      {r.tipo !== 'semanal' && (
        <div>
          <Rotulo
            dica={<p>A tarefa fica na tela até alguém fazer. Enquanto está no prazo, não baixa o % do dia; se o prazo acabar sem fazer, conta como não feita.</p>}
            exemplo={<>“Inventário do mês” com 3 dias: aparece no dia 1 e fica até o dia 3.</>}
          >
            Prazo para fazer
          </Rotulo>
          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Prazo para fazer">
            {PRAZOS.map((p) => (
              <button
                key={p.valor}
                type="button"
                role="radio"
                aria-checked={valor.prazo_dias === p.valor}
                disabled={p.valor > maximo}
                onClick={() => mudar({ prazo_dias: p.valor })}
                className={`${botao(valor.prazo_dias === p.valor)} disabled:opacity-40`}
              >
                {p.rotulo}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm text-tf-suave">
            {valor.prazo_dias > 0 ? `Fica na tela por até ${valor.prazo_dias + 1} dias, até ser feita.` : 'Aparece só no dia; não feita, conta como não feita.'}
            {maximo < PRAZO_MAXIMO && ` Com essa regra, o prazo vai até ${maximo + 1} ${maximo ? 'dias' : 'dia'} (para não encostar na próxima).`}
          </p>
        </div>
      )}
    </div>
  )
}
