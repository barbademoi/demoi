'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { calendarioDoPeriodo } from '@/lib/operacao/calendario'
import Icone from '@/components/bm2/Icone'
import { salvarOperacaoV2 } from './acoes'
import Recado from './Recado'
import type { BarbeariaAjustes } from './TelaAjustes'

const DIAS = [
  { chave: 'segunda', curto: 'Seg' },
  { chave: 'terca', curto: 'Ter' },
  { chave: 'quarta', curto: 'Qua' },
  { chave: 'quinta', curto: 'Qui' },
  { chave: 'sexta', curto: 'Sex' },
  { chave: 'sabado', curto: 'Sáb' },
  { chave: 'domingo', curto: 'Dom' },
]
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const VISIBILIDADE: { valor: BarbeariaAjustes['visibilidade']; titulo: string; texto: string }[] = [
  { valor: 'completo', titulo: 'Ranking completo', texto: 'Cada barbeiro vê a posição e os valores de todos.' },
  { valor: 'posicoes', titulo: 'Só as posições', texto: 'Vê 1º, 2º, 3º…, mas não o valor dos colegas.' },
  { valor: 'proprio', titulo: 'Só o próprio progresso', texto: 'Vê só a própria meta. Sem ranking e sem valores dos colegas.' },
]

/** Configuração da operação: grava pela mesma função do painel de sempre (todos os campos juntos). */
export default function AbaOperacao({ b }: { b: BarbeariaAjustes }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [ativos, setAtivos] = useState<Set<string>>(() => new Set((b.diasTrabalhados ?? DIAS.map((d) => ({ dia: d.chave, ativo: d.chave !== 'domingo' }))).filter((d) => d.ativo).map((d) => d.dia)))
  const [fechados, setFechados] = useState<string[]>(b.fechados)
  const [abertos, setAbertos] = useState<string[]>(b.abertos)
  const [abertura, setAbertura] = useState(b.abertura)
  const [fechamento, setFechamento] = useState(b.fechamento)
  const [diaFech, setDiaFech] = useState(String(b.diaFechamento))
  const [diasPadrao, setDiasPadrao] = useState(b.diasPadrao)
  const [evolucao, setEvolucao] = useState(b.evolucaoMinimo)
  const [modalidade, setModalidade] = useState(b.modalidade)
  const [clube, setClube] = useState(b.temAssinatura)
  const [visib, setVisib] = useState(b.visibilidade)
  const [ticket, setTicket] = useState(b.mostrarTicket)
  const [fatGeral, setFatGeral] = useState(b.mostrarFaturamento)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const diaFechMudou = String(b.diaFechamento) !== diaFech

  function mexeu() { setOk(null); setErro(null) }

  function salvar() {
    setErro(null)
    setOk(null)
    if (ativos.size === 0) { setErro('Marque pelo menos um dia em que a barbearia abre.'); return }
    const n = parseInt(diaFech, 10)
    if (!(n >= 1 && n <= 28)) { setErro('O dia em que o mês fecha vai de 1 a 28.'); return }
    if (diaFechMudou && !window.confirm('Mudar o dia em que o mês fecha muda o período das metas e pode deslocar o que já foi lançado. Mudar mesmo assim?')) return
    const fd = new FormData()
    for (const d of DIAS) if (ativos.has(d.chave)) fd.set(`dia_${d.chave}`, 'on')
    fd.set('dias_fechados', JSON.stringify(fechados))
    fd.set('dias_abertos', JSON.stringify(abertos))
    fd.set('horario_abertura', abertura)
    fd.set('horario_fechamento', fechamento)
    fd.set('modalidade', modalidade)
    fd.set('tem_assinatura', clube ? 'true' : 'false')
    fd.set('visibilidade_ranking', visib)
    fd.set('dia_fechamento', String(n))
    fd.set('mostrar_ticket_medio', ticket ? 'true' : 'false')
    fd.set('mostrar_faturamento_geral', fatGeral ? 'true' : 'false')
    fd.set('dias_trabalho_padrao', diasPadrao)
    fd.set('evolucao_faturamento_minimo', evolucao)
    iniciar(async () => {
      const r = await salvarOperacaoV2(fd)
      if ('error' in r) { setErro(r.error); return }
      setOk('Operação salva. O ritmo do dia já usa os dias novos.')
      router.refresh()
    })
  }

  const diasConfig = DIAS.map((d) => ({ dia: d.chave, ativo: ativos.has(d.chave) }))

  return (
    <div className="space-y-4">
      <section className="b2-cartao p-4" aria-labelledby="t-dias">
        <h2 id="t-dias" className="text-[15px] font-bold">Dias que a barbearia abre</h2>
        <p className="mb-3 text-[13px] text-b2-suave">É daqui que sai o &quot;quanto falta por dia&quot; da casa e de cada barbeiro.</p>
        <div className="grid grid-cols-7 gap-1.5">
          {DIAS.map((d) => {
            const on = ativos.has(d.chave)
            return (
              <button
                key={d.chave}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setAtivos((s) => { const n = new Set(s); if (n.has(d.chave)) n.delete(d.chave); else n.add(d.chave); return n })
                  mexeu()
                }}
                className={`min-h-[48px] rounded-xl border text-[13px] font-semibold ${on ? 'border-b2-ouro bg-b2-ouro/15 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup2 text-b2-fraco'}`}
              >
                {d.curto}
              </button>
            )
          })}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Abre às</span>
            <input type="time" value={abertura} onChange={(e) => { setAbertura(e.target.value); mexeu() }} className="b2-campo" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold">Fecha às</span>
            <input type="time" value={fechamento} onChange={(e) => { setFechamento(e.target.value); mexeu() }} className="b2-campo" />
          </label>
        </div>
      </section>

      <section className="b2-cartao p-4" aria-labelledby="t-cal">
        <h2 id="t-cal" className="text-[15px] font-bold">Folgas e feriados</h2>
        <p className="mb-3 text-[13px] text-b2-suave">
          Os feriados nacionais e os dias da semana fechados já vêm marcados. Toque num dia para fechar ou reabrir: viagem, reforma, feriado da cidade ou um feriado em que vai abrir.
        </p>
        <Calendario
          diasTrabalhados={diasConfig}
          fechados={fechados}
          abertos={abertos}
          onChange={(f, a) => { setFechados(f); setAbertos(a); mexeu() }}
        />
      </section>

      <section className="b2-cartao space-y-4 p-4" aria-labelledby="t-mes">
        <h2 id="t-mes" className="text-[15px] font-bold">Mês e ritmo</h2>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Dia em que o mês começa</span>
          <div className="flex items-center gap-3">
            <input type="number" inputMode="numeric" min={1} max={28} value={diaFech} onChange={(e) => { setDiaFech(e.target.value); mexeu() }} className="b2-campo b2-num w-24" />
            <span className="text-[13px] text-b2-suave">
              {diaFech === '1' ? 'Mês normal: do dia 1 ao último dia.' : `Do dia ${diaFech} ao dia ${Math.max(1, (parseInt(diaFech, 10) || 1) - 1)} do mês seguinte.`}
            </span>
          </div>
          {diaFechMudou && (
            <span className="mt-2 flex items-start gap-1.5 text-[12px] font-semibold text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={14} className="mt-0.5 shrink-0" />Não mude no meio do mês: o período das metas muda junto.
            </span>
          )}
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Dias de trabalho no mês (padrão)</span>
          <div className="flex items-center gap-3">
            <input type="number" inputMode="numeric" min={1} max={31} placeholder="—" value={diasPadrao} onChange={(e) => { setDiasPadrao(e.target.value); mexeu() }} className="b2-campo b2-num w-24" />
            <span className="text-[13px] text-b2-suave">
              {diasPadrao === '' ? 'Em branco: conta os dias abertos do calendário acima.' : `O ritmo de cada barbeiro é dividido por ${diasPadrao} dias. Quem tem um número próprio (aba Equipe) usa o dele.`}
            </span>
          </div>
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Mínimo para concorrer a &quot;Maior evolução&quot;</span>
          <div className="flex items-center gap-3">
            <span className="relative block w-32 shrink-0">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-b2-fraco">R$</span>
              <input type="number" inputMode="numeric" min={0} step={50} value={evolucao} onChange={(e) => { setEvolucao(e.target.value); mexeu() }} className="b2-campo b2-num !pl-9" />
            </span>
            <span className="text-[13px] text-b2-suave">Quem fez menos que isso no mês anterior não entra no destaque de evolução (evita R$ 50 → R$ 2.000 virar recorde).</span>
          </div>
        </label>
      </section>

      <section className="b2-cartao space-y-4 p-4" aria-labelledby="t-equipe-op">
        <h2 id="t-equipe-op" className="text-[15px] font-bold">Equipe e o que cada um vê</h2>
        <div>
          <p className="mb-2 text-[13px] font-semibold">Como você trabalha</p>
          <div className="grid grid-cols-2 gap-2">
            {(['equipe', 'sozinho'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={modalidade === m} onClick={() => { setModalidade(m); mexeu() }} className={`min-h-[48px] rounded-xl border text-[14px] font-semibold ${modalidade === m ? 'border-b2-ouro bg-b2-ouro/10 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup2'}`}>
                {m === 'equipe' ? 'Com equipe' : 'Sozinho'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-semibold">Tem clube de assinatura?</p>
          <div className="grid grid-cols-2 gap-2">
            {[true, false].map((v) => (
              <button key={String(v)} type="button" aria-pressed={clube === v} onClick={() => { setClube(v); mexeu() }} className={`min-h-[48px] rounded-xl border text-[14px] font-semibold ${clube === v ? 'border-b2-ouro bg-b2-ouro/10 text-b2-ouro-texto' : 'border-b2-borda bg-b2-sup2'}`}>
                {v ? 'Sim' : 'Não'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[13px] font-semibold">O que os barbeiros veem do ranking</p>
          <div className="space-y-2" role="radiogroup" aria-label="O que os barbeiros veem do ranking">
            {VISIBILIDADE.map((v) => {
              const on = visib === v.valor
              return (
                <button key={v.valor} type="button" role="radio" aria-checked={on} onClick={() => { setVisib(v.valor); mexeu() }} className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left ${on ? 'border-b2-ouro bg-b2-ouro/10' : 'border-b2-borda bg-b2-sup2'}`}>
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-b2-ouro' : 'border-b2-fraco'}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-b2-ouro" />}</span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold">{v.titulo}</span>
                    <span className="block text-[13px] text-b2-suave">{v.texto}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <Chave ligado={ticket} onChange={(v) => { setTicket(v); mexeu() }} titulo="Mostrar o ticket médio" texto="Faturamento dividido pelos atendimentos, no painel e na tela de cada barbeiro." />
        <Chave ligado={fatGeral} onChange={(v) => { setFatGeral(v); mexeu() }} titulo="Mostrar o faturamento da casa em R$" texto="Desligado, a equipe vê só a barra e a porcentagem da meta da casa." />
      </section>

      <div className="sticky bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-30 lg:bottom-4">
        <div className="b2-cartao space-y-2 p-3 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.5)]">
          <Recado erro={erro} ok={ok} />
          <button type="button" onClick={salvar} disabled={pendente} className="b2-botao w-full">{pendente ? 'Salvando…' : 'Salvar operação'}</button>
        </div>
      </div>
    </div>
  )
}

function Chave({ ligado, onChange, titulo, texto }: { ligado: boolean; onChange: (v: boolean) => void; titulo: string; texto: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} onClick={() => onChange(!ligado)} className="flex w-full items-start gap-3 rounded-xl border border-b2-borda bg-b2-sup2 p-3 text-left">
      <span className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors ${ligado ? 'bg-b2-ouro' : 'bg-b2-sup3'}`}>
        <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${ligado ? 'translate-x-4' : ''}`} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-semibold">{titulo}</span>
        <span className="block text-[13px] text-b2-suave">{texto}</span>
      </span>
    </button>
  )
}

/**
 * Calendário de exceções. Mesmo comportamento do painel de sempre: cada toque
 * alterna o dia, e a data só entra numa lista quando muda o que a regra
 * (dia da semana, feriado) diria sozinha.
 */
function Calendario({ diasTrabalhados, fechados, abertos, onChange }: {
  diasTrabalhados: { dia: string; ativo: boolean }[]
  fechados: string[]
  abertos: string[]
  onChange: (fechados: string[], abertos: string[]) => void
}) {
  const hoje = new Date()
  const [mes, setMes] = useState(hoje.getMonth())
  const [ano, setAno] = useState(hoje.getFullYear())
  const primeiro = `${ano}-${String(mes + 1).padStart(2, '0')}-01`
  const ultimoDia = new Date(ano, mes + 1, 0).getDate()
  const ultimo = `${ano}-${String(mes + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`
  const dias = useMemo(
    () => calendarioDoPeriodo(primeiro, ultimo, { diasTrabalhados, fechadosManuais: fechados, abertosManuais: abertos }),
    [primeiro, ultimo, diasTrabalhados, fechados, abertos],
  )
  const vazios = new Date(`${primeiro}T12:00:00`).getDay()
  const andar = (delta: number) => {
    const d = new Date(ano, mes + delta, 1)
    setMes(d.getMonth())
    setAno(d.getFullYear())
  }
  const alternar = (iso: string) => {
    const dia = dias.find((d) => d.data === iso)
    if (!dia) return
    const semFechado = fechados.filter((d) => d !== iso)
    const semAberto = abertos.filter((d) => d !== iso)
    if (dia.aberto) {
      if (dia.motivo === null && abertos.includes(iso)) onChange(semFechado, semAberto)
      else onChange([...semFechado, iso], semAberto)
      return
    }
    if (dia.motivo === 'manual') onChange(semFechado, semAberto)
    else onChange(semFechado, [...semAberto, iso])
  }
  const totalAbertos = dias.filter((d) => d.aberto).length
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <button type="button" onClick={() => andar(-1)} aria-label="Mês anterior" className="grid h-10 w-10 place-items-center rounded-xl bg-b2-sup2 text-b2-suave"><Icone nome="voltar" tamanho={18} /></button>
        <span className="text-[14px] font-semibold capitalize">{MESES[mes]} {ano}</span>
        <button type="button" onClick={() => andar(1)} aria-label="Próximo mês" className="grid h-10 w-10 place-items-center rounded-xl bg-b2-sup2 text-b2-suave"><Icone nome="seta" tamanho={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((n, i) => <div key={i} className="pb-1 text-center text-[11px] font-semibold text-b2-fraco">{n}</div>)}
        {Array.from({ length: vazios }, (_, i) => <div key={`v${i}`} />)}
        {dias.map((d) => {
          const num = Number(d.data.slice(8, 10))
          const titulo = d.aberto
            ? (d.feriado ? `${d.feriado.nome}: aberto` : 'Aberto')
            : d.motivo === 'feriado' ? d.feriado!.nome : d.motivo === 'semana' ? 'Fecha neste dia da semana' : 'Fechado por você'
          return (
            <button
              key={d.data}
              type="button"
              title={titulo}
              aria-label={`${num}: ${titulo}`}
              onClick={() => alternar(d.data)}
              className={`b2-num relative h-11 rounded-lg border text-[13px] ${d.aberto ? 'border-b2-borda bg-b2-sup2' : 'border-b2-alerta/40 bg-b2-alerta/10 text-b2-alerta-texto'}`}
            >
              {num}
              {d.feriado && <span aria-hidden className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${d.aberto ? 'bg-b2-suave' : 'bg-b2-alerta-texto'}`} />}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-[12px] text-b2-suave">{totalAbertos} {totalAbertos === 1 ? 'dia aberto' : 'dias abertos'} em {MESES[mes]} · laranja = fechado · o ponto marca feriado</p>
    </div>
  )
}
