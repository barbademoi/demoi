'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { lancarDiaBarbeiro, marcarNaoPontuei, reabrirDia } from '@/app/b/[codigo]/actions'
import Icone from '@/components/bm2/Icone'
import { dataCurta, dataPorExtenso } from '@/lib/bm2/formato'
import type { ServicoLancar } from '@/lib/bm2/ferramentas'
import { NOME_TURBO } from '@/lib/bm2/nomesApps'

function Contador({ valor, onMenos, onMais, nome }: { valor: number; onMenos: () => void; onMais: () => void; nome: string }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button type="button" onClick={onMenos} disabled={valor === 0} aria-label={`Tirar 1 de ${nome}`}
        className="grid h-11 w-11 place-items-center rounded-xl bg-b2-sup2 text-[22px] font-semibold text-b2-texto ring-1 ring-b2-borda disabled:opacity-35">−</button>
      <span className={`b2-num w-9 text-center text-[22px] font-extrabold ${valor > 0 ? 'text-b2-texto' : 'text-b2-fraco'}`} aria-live="polite">{valor}</span>
      <button type="button" onClick={onMais} aria-label={`Somar 1 de ${nome}`}
        className="grid h-11 w-11 place-items-center rounded-xl bg-b2-ouro/15 text-[22px] font-semibold text-b2-ouro-texto ring-1 ring-b2-ouro/30">+</button>
    </div>
  )
}

function ListaServicos({ servicos, contadores, mudar, turbo }: { servicos: ServicoLancar[]; contadores: Record<string, number>; mudar: (id: string, d: number) => void; turbo?: Set<string> }) {
  return (
    <ul className="divide-y divide-b2-borda">
      {servicos.map((s) => (
        <li key={s.id} className="flex items-center gap-3 py-2.5">
          <span className="w-8 shrink-0 text-center text-[24px]" aria-hidden>{s.emoji}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold">{s.nome}</p>
            <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-b2-suave">
              {s.pontos} {s.pontos === 1 ? 'ponto' : 'pontos'} cada
              {turbo?.has(s.id) && (
                <span className="inline-flex items-center gap-1 font-semibold text-b2-ouro-texto" title={`Vem do ${NOME_TURBO}`}>
                  <Icone nome="foguete" tamanho={12} />
                  Turbo
                </span>
              )}
            </p>
          </div>
          <Contador valor={contadores[s.id] ?? 0} nome={s.nome} onMenos={() => mudar(s.id, -1)} onMais={() => mudar(s.id, 1)} />
        </li>
      ))}
    </ul>
  )
}

export default function LancarV2({
  codigo, servicos, controleHoje, hojeIso, dias, pontosMes, minPontos, diasEmAberto, diasMarcados, turbo = [],
}: {
  codigo: string
  servicos: ServicoLancar[]
  controleHoje: Record<string, number>
  hojeIso: string
  dias: { data: string; pontos: number }[]
  pontosMes: number
  minPontos: number
  diasEmAberto: string[]
  diasMarcados: string[]
  /** Serviços que vêm das vendas de extras: a venda tocada já pontua. */
  turbo?: string[]
}) {
  const router = useRouter()
  const doTurbo = useMemo(() => new Set(turbo), [turbo])
  const [pendente, iniciar] = useTransition()
  const [contadores, setContadores] = useState<Record<string, number>>(() => Object.fromEntries(servicos.map((s) => [s.id, controleHoje[s.id] ?? 0])))
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const [diaAberto, setDiaAberto] = useState<string | null>(null)
  const [contDia, setContDia] = useState<Record<string, number>>({})

  const totalHoje = useMemo(() => servicos.reduce((s, x) => s + (contadores[x.id] ?? 0) * x.pontos, 0), [contadores, servicos])
  const jaSalvoHoje = useMemo(() => servicos.reduce((s, x) => s + (controleHoje[x.id] ?? 0) * x.pontos, 0), [controleHoje, servicos])
  const mesComHoje = pontosMes - jaSalvoHoje + totalHoje
  const mudou = servicos.some((s) => (contadores[s.id] ?? 0) !== (controleHoje[s.id] ?? 0))
  const pctMin = minPontos > 0 ? Math.min(100, Math.round((mesComHoje / minPontos) * 100)) : 100
  const maxDia = Math.max(1, ...dias.slice(0, 7).map((d) => d.pontos))

  function mudar(id: string, d: number) {
    setMsg(null)
    setContadores((p) => ({ ...p, [id]: Math.max(0, (p[id] ?? 0) + d) }))
  }

  function salvarHoje() {
    setMsg(null)
    iniciar(async () => {
      const r = await lancarDiaBarbeiro({ linkCodigo: codigo, data: hojeIso, servicos: servicos.map((s) => ({ servico_id: s.id, quantidade: contadores[s.id] ?? 0 })) })
      if (r?.error) { setMsg({ tipo: 'erro', texto: r.error }); return }
      setMsg({ tipo: 'ok', texto: 'Dia salvo! O dono já pode ver.' })
      router.refresh()
    })
  }

  function abrirDia(dia: string) {
    setMsg(null)
    setDiaAberto((x) => (x === dia ? null : dia))
    setContDia(Object.fromEntries(servicos.map((s) => [s.id, 0])))
  }

  function salvarDia(dia: string) {
    const total = servicos.reduce((s, x) => s + (contDia[x.id] ?? 0), 0)
    if (total === 0) { setMsg({ tipo: 'erro', texto: 'Some pelo menos 1 serviço, ou toque em "Não pontuei".' }); return }
    iniciar(async () => {
      const r = await lancarDiaBarbeiro({ linkCodigo: codigo, data: dia, servicos: servicos.map((s) => ({ servico_id: s.id, quantidade: contDia[s.id] ?? 0 })) })
      if (r?.error) { setMsg({ tipo: 'erro', texto: r.error }); return }
      setDiaAberto(null)
      setMsg({ tipo: 'ok', texto: `${dataCurta(dia)} lançado.` })
      router.refresh()
    })
  }

  function naoPontuei(dia: string) {
    iniciar(async () => {
      const r = await marcarNaoPontuei(codigo, dia)
      if (r?.error) { setMsg({ tipo: 'erro', texto: r.error }); return }
      router.refresh()
    })
  }

  function reabrir(dia: string) {
    iniciar(async () => {
      const r = await reabrirDia(codigo, dia)
      if (r?.error) { setMsg({ tipo: 'erro', texto: r.error }); return }
      router.refresh()
    })
  }

  return (
    <div className="space-y-4 px-4">
      {diasEmAberto.length > 0 && (
        <section className="b2-cartao border border-b2-alerta/40 p-4" aria-labelledby="t-abertos">
          <h2 id="t-abertos" className="flex items-center gap-2 text-[15px] font-bold">
            <Icone nome="alerta" tamanho={18} className="text-b2-alerta-texto" />
            {diasEmAberto.length === 1 ? '1 dia sem lançamento' : `${diasEmAberto.length} dias sem lançamento`}
          </h2>
          <p className="mt-1 text-[13px] text-b2-suave">Lance o que fez nesses dias, ou marque que não pontuou.</p>
          <ul className="mt-3 space-y-2">
            {diasEmAberto.map((dia) => (
              <li key={dia} className="rounded-xl bg-b2-sup2 p-3">
                <div className="flex items-center gap-2">
                  <p className="flex-1 text-[14px] font-semibold first-letter:uppercase">{dataPorExtenso(dia)}</p>
                  <button type="button" onClick={() => abrirDia(dia)} className="rounded-full bg-b2-ouro/15 px-3 py-2 text-[13px] font-semibold text-b2-ouro-texto">
                    {diaAberto === dia ? 'Fechar' : 'Lançar'}
                  </button>
                  <button type="button" onClick={() => naoPontuei(dia)} disabled={pendente} className="rounded-full px-3 py-2 text-[13px] font-semibold text-b2-suave ring-1 ring-b2-borda">
                    Não pontuei
                  </button>
                </div>
                {diaAberto === dia && (
                  <div className="mt-2">
                    <ListaServicos servicos={servicos} contadores={contDia} turbo={doTurbo} mudar={(id, d) => setContDia((p) => ({ ...p, [id]: Math.max(0, (p[id] ?? 0) + d) }))} />
                    <button type="button" onClick={() => salvarDia(dia)} disabled={pendente} className="b2-botao mt-2 w-full">
                      {pendente ? 'Salvando…' : `Salvar ${dataCurta(dia)}`}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="b2-cartao p-4" aria-labelledby="t-hoje">
        <div className="flex items-baseline justify-between">
          <h2 id="t-hoje" className="b2-titulo text-[17px] font-bold">Hoje</h2>
          <span className="text-[13px] text-b2-suave first-letter:uppercase">{dataPorExtenso(hojeIso)}</span>
        </div>
        {servicos.length === 0 ? (
          <p className="mt-3 text-[14px] text-b2-suave">O dono ainda não cadastrou os serviços desta campanha.</p>
        ) : (
          <>
            <ListaServicos servicos={servicos} contadores={contadores} mudar={mudar} turbo={doTurbo} />
            {doTurbo.size > 0 && (
              <p className="mt-2 flex gap-2 rounded-xl bg-b2-sup2 px-3 py-2 text-[12.5px] text-b2-suave">
                <Icone nome="foguete" tamanho={15} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
                <span>Os serviços do {NOME_TURBO} já pontuam quando você toca “vendi” nas suas vendas. Não precisa lançar de novo: o número aqui já vem com elas.</span>
              </p>
            )}
          </>
        )}
      </section>

      {servicos.length > 0 && (
        <section className="b2-cartao sticky bottom-[calc(100px+env(safe-area-inset-bottom,0px))] z-30 p-4 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.5)]">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[12px] text-b2-suave">Pontos de hoje</p>
              <p className="b2-num text-[30px] font-extrabold leading-none">{totalHoje}</p>
            </div>
            <div className="text-right">
              <p className="text-[12px] text-b2-suave">No mês</p>
              <p className="b2-num text-[18px] font-bold">{mesComHoje} pts</p>
            </div>
          </div>
          {minPontos > 0 && (
            <div className="mt-2">
              <div className="h-2 rounded-full bg-b2-sup3" role="progressbar" aria-valuenow={pctMin} aria-valuemin={0} aria-valuemax={100} aria-label="Pontos para entrar na premiação">
                <div className={`h-full rounded-full ${pctMin >= 100 ? 'bg-b2-bom' : 'b2-enche-x'}`} style={{ width: `${pctMin}%` }} />
              </div>
              <p className="mt-1 text-[12px] text-b2-suave">
                {mesComHoje >= minPontos ? 'Você já entrou na premiação do mês.' : `Faltam ${minPontos - mesComHoje} pontos para entrar na premiação (mínimo ${minPontos}).`}
              </p>
            </div>
          )}
          {msg && (
            <p role="status" className={`mt-2 text-[13px] font-semibold ${msg.tipo === 'ok' ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{msg.texto}</p>
          )}
          <button type="button" onClick={salvarHoje} disabled={pendente || !mudou} className="b2-botao mt-3 w-full">
            <Icone nome="ok" tamanho={18} />
            {pendente ? 'Salvando…' : mudou ? 'Salvar meu dia' : jaSalvoHoje > 0 ? 'Dia salvo' : 'Some os serviços acima'}
          </button>
        </section>
      )}

      {dias.length > 0 && (
        <section className="b2-cartao p-4" aria-labelledby="t-ultimos">
          <h2 id="t-ultimos" className="mb-3 text-[15px] font-bold">Seus últimos dias</h2>
          <ul className="space-y-2">
            {dias.slice(0, 7).map((d) => (
              <li key={d.data} className="flex items-center gap-3">
                <span className="w-14 shrink-0 text-[12px] text-b2-suave">{d.data === hojeIso ? 'Hoje' : dataCurta(d.data)}</span>
                <div className="h-2 flex-1 rounded-full bg-b2-sup3"><div className="h-full rounded-full b2-enche-x" style={{ width: `${Math.round((d.pontos / maxDia) * 100)}%` }} /></div>
                <span className="b2-num w-16 shrink-0 text-right text-[13px] font-semibold">{d.pontos} pts</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {diasMarcados.length > 0 && (
        <section className="b2-cartao p-4" aria-labelledby="t-marcados">
          <h2 id="t-marcados" className="text-[15px] font-bold">Dias marcados como &ldquo;não pontuei&rdquo;</h2>
          <ul className="mt-2 divide-y divide-b2-borda">
            {diasMarcados.map((dia) => (
              <li key={dia} className="flex items-center justify-between py-2">
                <span className="text-[14px] first-letter:uppercase">{dataPorExtenso(dia)}</span>
                <button type="button" onClick={() => reabrir(dia)} disabled={pendente} className="rounded-full px-3 py-2 text-[13px] font-semibold text-b2-ouro-texto ring-1 ring-b2-borda">Reabrir</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
