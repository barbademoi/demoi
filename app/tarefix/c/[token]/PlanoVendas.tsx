'use client'

import { useEffect, useRef, useState } from 'react'
import { nivelPorId, resumoDoBarbeiro, type Extrato, type PlanoTela } from '@/lib/tarefix/planoVendasRegras'
import { dataCurta, NOMES_DIAS_CURTOS, diaDaSemana, somarDias } from '@/lib/tarefix/datas'
import { COMO_OFERECER, fraseDaVez, frasesDoItem } from '@/lib/tarefix/frasesVenda'
import { ligarSom, prepararSom, somLigado, tocarCaixa } from '@/lib/tarefix/somCaixa'

/** R$ sem centavos quando redondo; com centavos quando não (o valor é exato). */
const real = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })
const reaisC = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Plano de vendas do colaborador: o que oferecer hoje, com check e contador do mês. */
export function PlanoVendas({
  plano,
  ocupada,
  aoVender,
  aoDesfazer,
  aoVenderDia,
}: {
  plano: PlanoTela
  ocupada: string | null
  aoVender: (id: string, assinante: boolean) => Promise<boolean> | void
  aoDesfazer: (id: string) => void
  /** venda esquecida: marca num dia anterior (ontem/anteontem) */
  aoVenderDia?: (id: string, assinante: boolean, data: string) => Promise<boolean>
}) {
  const faltam = plano.itens.filter((i) => i.feitas < i.meta).length
  const [festa, setFesta] = useState<{ valor: number; titulo: string; n: number } | null>(null)
  const [som, setSom] = useState(true)
  useEffect(() => setSom(somLigado()), [])

  async function vender(i: PlanoTela['itens'][number], assinante = false) {
    const jaFeito = i.tipo === 'dia' && i.feitas >= i.meta
    if (som) prepararSom() // dentro do toque: libera o áudio no celular
    const ok = await aoVender(i.id, assinante)
    if (ok === false || jaFeito) return
    const valor = assinante && i.assinante ? i.assinante.valor : i.valor
    if (valor && valor > 0) setFesta({ valor, titulo: assinante ? `${i.titulo} · assinante` : i.titulo, n: Date.now() })
    tocarCaixa()
    void soltarConfeteVerde()
  }

  function trocarSom() {
    const novo = !som
    setSom(novo)
    ligarSom(novo)
    if (novo) {
      prepararSom()
      tocarCaixa()
    }
  }

  return (
    <>
    {festa && <Comemoracao key={festa.n} valor={festa.valor} titulo={festa.titulo} ganhoMes={plano.dinheiro?.ganho ?? null} aoFechar={() => setFesta(null)} />}
    <section className="mt-4 overflow-hidden rounded-2xl border-2 border-[#D4A017] bg-[#D4A017]/10">
      <div className="px-4 pb-1 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">💈 Plano de vendas</h2>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={trocarSom} aria-pressed={som} className="rounded-full border border-[#D4A017]/50 px-2.5 py-1 text-xs font-bold text-tf-suave">
              {som ? '🔊 Som ligado' : '🔇 Sem som'}
            </button>
            <a href="/tarefix/como-usar-extrafix#barbeiro" className="flex h-7 w-7 items-center justify-center rounded-full border border-[#D4A017]/50 text-sm font-black text-tf-suave" aria-label="Como usar o plano de vendas" title="Como usar">
              ?
            </a>
          </div>
        </div>
        <p className="text-sm text-tf-suave">
          {plano.itens.length === 0
            ? 'Tudo vendido! 🎉'
            : faltam === 0
              ? 'Tudo o que era para hoje já foi vendido. 🎉'
              : `Ofereça para cada cliente. ${faltam === 1 ? 'Falta 1 serviço' : `Faltam ${faltam} serviços`}.`}
          {plano.lembrete?.ativo && ` Lembrete de hora em hora, das ${plano.lembrete.inicio} às ${plano.lembrete.fim}.`}
        </p>
      </div>
      {plano.dia && <SeuResumo r={resumoDoBarbeiro(plano.extrato, plano.dia)} />}
      {plano.dinheiro && <Dinheiro d={plano.dinheiro} />}
      <details className="mx-3 mt-2 rounded-xl bg-tf-card px-3 py-2 text-sm">
        <summary className="cursor-pointer select-none py-1 font-bold">💡 Como oferecer sem empurrar</summary>
        <ol className="mt-1 list-decimal space-y-1 pb-1 pl-5 text-tf-suave">
          {COMO_OFERECER.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </details>
      <ul className="space-y-2 p-3">
        {plano.itens.map((i) => {
          const ehMes = i.tipo === 'mes'
          const feito = i.feitas >= i.meta
          const original = i.metaOriginal ?? i.meta
          const passou = ehMes && i.feitas >= original
          const ajustada = ehMes && !passou && i.meta < original
          const ocupado = ocupada === `pv-${i.id}`
          const frase = fraseDaVez(frasesDoItem(i), new Date().getDate())
          // serviço do dia: some depois do check; meta do mês: nunca trava, sempre dá para vender mais
          const mostrarBotao = ehMes || !feito
          return (
            <li key={i.id} className={`rounded-xl bg-tf-card p-3 ${!ehMes && feito ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className={`font-extrabold leading-snug ${!ehMes && feito ? 'line-through decoration-2' : ''}`}>
                    {i.titulo}
                    {i.natureza === 'produto' && <span className="ml-2 rounded-full bg-tf-fundo px-2 py-0.5 align-middle text-xs font-bold text-tf-suave">produto</span>}
                    {passou && <span className="ml-1.5 text-[#0E7A3B]">✓</span>}
                  </p>
                  {!feito && frase && <p className="mt-0.5 text-sm text-tf-suave">💬 {frase}</p>}
                  {!!i.valor && mostrarBotao && (
                    <p className="mt-0.5 text-xs font-bold text-[#0E7A3B]">
                      {reaisC(i.valor)} no seu bolso por venda
                      {i.assinante && <span className="font-semibold text-tf-suave"> · assinante {reaisC(i.assinante.valor)}</span>}
                    </p>
                  )}
                  {ehMes && (
                    <div className="mt-2">
                      <div className="flex justify-between gap-2 text-xs font-bold text-tf-suave">
                        <span>{passou ? 'Meta do serviço batida' : 'Meta do mês'}</span>
                        <span className={passou ? 'text-[#0E7A3B]' : ''}>
                          {i.feitas} de {passou ? original : i.meta}
                          {passou && i.feitas > original && ` (+${i.feitas - original} a mais 🔥)`}
                        </span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-tf-borda">
                        <div className={`h-full rounded-full ${passou ? 'bg-[#0E7A3B]' : 'bg-[#D4A017]'}`} style={{ width: `${Math.min(100, Math.round((i.feitas / (passou ? original : i.meta)) * 100))}%` }} />
                      </div>
                      {ajustada && (
                        <p className="mt-1 text-xs text-tf-suave">
                          Meta ajustada: <s>{original}</s> → <b className="text-tf-texto">{i.meta}</b>, porque você vendeu mais de outro serviço 💪
                        </p>
                      )}
                      {passou && <p className="mt-1 text-xs text-tf-suave">Pode continuar vendendo: cada venda a mais diminui a meta dos outros serviços.</p>}
                    </div>
                  )}
                  {!ehMes && <p className="mt-1 text-xs font-bold text-tf-suave">{feito ? 'Vendido hoje ✓' : 'Para hoje'}</p>}
                </div>
                {mostrarBotao && (
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <button type="button" disabled={ocupado} onClick={() => void vender(i)} className="tf-botao !min-h-[44px] !bg-[#0E7A3B] !px-4 text-sm">
                      {ocupado ? '…' : ehMes ? '+1 vendi' : 'Vendi ✓'}
                    </button>
                    {i.assinante && (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => void vender(i, true)}
                        className="flex min-h-[44px] flex-col items-center justify-center rounded-full border-2 border-[#0E7A3B] px-3 text-sm font-extrabold leading-tight text-[#0E7A3B] disabled:opacity-50"
                        aria-label={`${i.titulo}: vendi para assinante, com ${i.assinante.desconto}% de desconto`}
                      >
                        <span>{ocupado ? '…' : '+1 assinante'}</span>
                        <span className="text-[10px] font-bold opacity-80">−{i.assinante.desconto.toLocaleString('pt-BR')}%</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
              {i.hoje > 0 && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => window.confirm(`Desfazer a última venda de ${i.titulo} hoje?\n\nUse só se marcou por engano. O dono é avisado.`) && aoDesfazer(i.id)}
                  className="mt-1 text-xs font-bold text-tf-suave underline"
                >
                  Desfazer a última de hoje
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {plano.batidasMes.length > 0 && (
        <p className="border-t border-[#D4A017]/30 px-4 py-3 text-sm font-bold">
          🏆 Meta do mês batida: {plano.batidasMes.map((b) => `${b.titulo} (${b.meta})`).join(', ')}
        </p>
      )}
      {plano.extrato && <MeuExtrato e={plano.extrato} />}
      {aoVenderDia && plano.dia && <VendaEsquecida plano={plano} hoje={plano.dia} ocupada={ocupada} aoVender={aoVenderDia} />}
    </section>
    </>
  )
}

/** Venda esquecida: marcar uma venda de ontem ou anteontem (entra no dia certo e o dono é avisado). */
function VendaEsquecida({ plano, hoje, ocupada, aoVender }: { plano: PlanoTela; hoje: string; ocupada: string | null; aoVender: (id: string, assinante: boolean, data: string) => Promise<boolean> }) {
  const [aberto, setAberto] = useState(false)
  const ontem = somarDias(hoje, -1)
  const [dia, setDia] = useState(ontem)
  const [feito, setFeito] = useState<string | null>(null)
  const nomeDia = (d: string) => `${NOMES_DIAS_CURTOS[diaDaSemana(d)]} ${dataCurta(d)}`
  const itens = plano.itens.filter((i) => i.tipo === 'mes')
  if (!itens.length) return null
  async function marcar(i: PlanoTela['itens'][number], assinante: boolean) {
    setFeito(null)
    const ok = await aoVender(i.id, assinante, dia)
    if (ok) setFeito(`✓ Marcada: ${i.titulo}${assinante ? ' (assinante)' : ''}, venda de ${nomeDia(dia)}. O dono foi avisado.`)
  }
  return (
    <div className="mx-3 mb-3">
      {!aberto ? (
        <button type="button" onClick={() => setAberto(true)} className="w-full rounded-xl border border-dashed border-[#D4A017] px-3 py-2.5 text-sm font-bold text-tf-suave">
          📝 Esqueci de marcar uma venda de ontem
        </button>
      ) : (
        <div className="rounded-xl bg-tf-card p-3 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">📝 Venda esquecida</p>
            <button type="button" onClick={() => setAberto(false)} className="text-xs font-bold text-tf-suave underline">
              Fechar
            </button>
          </div>
          <p className="mt-0.5 text-xs text-tf-suave">Entra no dia da venda, aparece como “marcada depois” no seu extrato e o dono é avisado. Mais antiga que isso? Peça para o dono lançar.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {[ontem, somarDias(hoje, -2)].map((d, k) => (
              <button
                key={d}
                type="button"
                aria-pressed={dia === d}
                onClick={() => setDia(d)}
                className={`min-h-[44px] rounded-xl border px-2 text-sm font-bold ${dia === d ? 'border-[#0E7A3B] bg-[#0E7A3B]/10 text-[#0E7A3B]' : 'border-tf-borda text-tf-suave'}`}
              >
                {k === 0 ? 'Ontem' : 'Anteontem'} · {nomeDia(d)}
              </button>
            ))}
          </div>
          <ul className="mt-2 divide-y divide-tf-borda">
            {itens.map((i) => {
              const ocupado = ocupada === `pv-${i.id}`
              return (
                <li key={i.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 font-semibold">{i.titulo}</span>
                  <span className="flex shrink-0 gap-1.5">
                    <button type="button" disabled={ocupado} onClick={() => void marcar(i, false)} className="min-h-[40px] rounded-full bg-[#0E7A3B] px-3 text-xs font-extrabold text-white disabled:opacity-50">
                      {ocupado ? '…' : '+1'}
                    </button>
                    {i.assinante && (
                      <button type="button" disabled={ocupado} onClick={() => void marcar(i, true)} className="min-h-[40px] rounded-full border-2 border-[#0E7A3B] px-2.5 text-xs font-extrabold text-[#0E7A3B] disabled:opacity-50">
                        +1 assinante
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
          {feito && <p className="mt-2 rounded-lg bg-[#0E7A3B]/10 px-3 py-2 text-xs font-bold text-[#0E7A3B]">{feito}</p>}
        </div>
      )}
    </div>
  )
}

/** Extrato do mês: cada venda, o valor e a comissão (o mesmo que o dono vê no fechamento). */
function MeuExtrato({ e }: { e: Extrato }) {
  const dias = Array.from(new Set(e.linhas.map((l) => l.data)))
  return (
    <details className="mx-3 mb-3 rounded-xl bg-tf-card px-3 py-2 text-sm">
      <summary className="cursor-pointer select-none py-1 font-bold">
        📄 Minhas vendas do mês
        <span className="font-semibold text-tf-suave">
          {' '}
          · {e.vendas} venda{e.vendas === 1 ? '' : 's'}
          {e.comissao > 0 && ` · ${e.estimado ? '≈ ' : ''}${reaisC(e.comissao)} pra você`}
        </span>
      </summary>
      {e.vendas === 0 ? (
        <p className="pb-1 text-tf-suave">Nenhuma venda marcada este mês ainda.</p>
      ) : (
        <div className="pb-1">
          {dias.map((d) => (
            <div key={d} className="mt-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-tf-suave">
                {NOMES_DIAS_CURTOS[diaDaSemana(d)]}, {dataCurta(d)}
              </p>
              <ul className="divide-y divide-tf-borda">
                {e.linhas
                  .filter((l) => l.data === d)
                  .map((l) => (
                    <li key={l.id} className="flex items-baseline justify-between gap-2 py-1.5">
                      <span className="min-w-0">
                        <span className="font-semibold">{l.titulo}</span>
                        {l.assinante && <span className="ml-1 text-xs font-bold text-tf-suave">· assinante{l.desconto ? ` −${l.desconto.toLocaleString('pt-BR')}%` : ''}</span>}
                        {l.depois && <span className="ml-1 text-xs font-bold text-tf-suave">· marcada depois</span>}
                        {l.peloDono && <span className="ml-1 text-xs font-bold text-tf-suave">· pelo dono</span>}
                      </span>
                      <span className="shrink-0 text-right text-xs text-tf-suave">
                        {reaisC(l.preco)} · <b className="text-[#0E7A3B]">{l.estimado ? '≈ ' : ''}{reaisC(l.comissao)}</b>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          <div className="mt-2 flex items-baseline justify-between gap-2 border-t-2 border-tf-borda pt-2 font-extrabold">
            <span>Total do mês</span>
            <span className="text-right">
              <span className="text-xs font-bold text-tf-suave">{reaisC(e.cheio)} em extras · </span>
              <span className="text-[#0E7A3B]">{e.estimado ? '≈ ' : ''}{reaisC(e.comissao)}</span>
            </span>
          </div>
          <p className="mt-1 text-[11px] text-tf-suave">Primeiro o valor que o cliente pagou, depois a sua comissão (em verde). É o mesmo extrato que o dono vê no fechamento.</p>
        </div>
      )}
    </details>
  )
}

const NEON = '#39FF14'
const reais2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

async function soltarConfeteVerde() {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  try {
    navigator.vibrate?.([80, 40, 80, 40, 220])
  } catch {
    /* sem vibração: tudo bem */
  }
  const confetti = (await import('canvas-confetti')).default
  const cores = [NEON, '#7CFF5E', '#D4A017', '#FFE066', '#FFFFFF']
  confetti({ particleCount: 140, spread: 90, origin: { y: 0.55 }, colors: cores, disableForReducedMotion: true, zIndex: 2000 })
  setTimeout(() => confetti({ particleCount: 90, spread: 130, startVelocity: 35, origin: { y: 0.5 }, colors: cores, disableForReducedMotion: true, zIndex: 2000 }), 280)
}

/** Tela cheia de "dinheiro entrando": o valor da comissão gigante, em verde neon. */
function Comemoracao({ valor, titulo, ganhoMes, aoFechar }: { valor: number; titulo: string; ganhoMes: number | null; aoFechar: () => void }) {
  const fechar = useRef(aoFechar)
  fechar.current = aoFechar
  useEffect(() => {
    const t = setTimeout(() => fechar.current(), 3200)
    return () => clearTimeout(t)
  }, [])
  return (
    <div
      role="dialog"
      aria-label={`Venda realizada: mais ${reais2(valor)} reais de comissão`}
      onClick={aoFechar}
      className="fixed inset-0 z-[1000] flex cursor-pointer flex-col items-center justify-center px-4 text-center"
      style={{ background: 'radial-gradient(circle at 50% 45%, #0f3d10 0%, #07130a 50%, #05060c 100%)', animation: 'tfFestaFundo .25s ease-out' }}
    >
      <style>{`
        @keyframes tfFestaFundo { from { opacity: 0 } to { opacity: 1 } }
        @keyframes tfFestaValor { 0% { transform: scale(.3); opacity: 0 } 60% { transform: scale(1.12); opacity: 1 } 80% { transform: scale(.97) } 100% { transform: scale(1) } }
        @keyframes tfFestaBrilho { 0%,100% { text-shadow: 0 0 18px rgba(57,255,20,.85), 0 0 48px rgba(57,255,20,.45) } 50% { text-shadow: 0 0 30px rgba(57,255,20,1), 0 0 80px rgba(57,255,20,.65) } }
      `}</style>
      <p className="text-sm font-black uppercase tracking-[0.25em] text-[#b9ffb0]">💰 Venda realizada</p>
      <div className="mt-2 flex items-start justify-center font-black leading-none" style={{ color: NEON, animation: 'tfFestaValor .55s cubic-bezier(.2,.9,.3,1.2) both, tfFestaBrilho 1.4s ease-in-out .55s infinite' }}>
        <span className="mr-1 mt-[0.35em] text-[clamp(28px,9vw,56px)]">+R$</span>
        <span className="text-[clamp(72px,24vw,150px)] tracking-tight">{reais2(valor)}</span>
      </div>
      <p className="mt-3 text-base font-bold text-[#e9ffe4]">na sua comissão · {titulo}</p>
      {!!ganhoMes && ganhoMes > 0 && (
        <p className="mt-4 rounded-full border border-[#39FF14]/40 bg-black/30 px-4 py-2 text-sm font-bold text-[#e9ffe4]">
          Já são <span style={{ color: NEON }}>R$ {reais2(ganhoMes)}</span> em extras este mês
        </p>
      )}
      <p className="mt-8 text-xs text-[#e9ffe4]/60">Toque para continuar</p>
    </div>
  )
}

/** Anel de progresso (visual próprio do plano de vendas, diferente do termômetro das tarefas). */
function Anel({ pct }: { pct: number }) {
  const r = 46
  const c = 2 * Math.PI * r
  const feito = Math.max(0, Math.min(100, pct))
  return (
    <svg viewBox="0 0 112 112" className="h-28 w-28 shrink-0" role="img" aria-label={`${feito}% da meta do mês`}>
      <defs>
        <linearGradient id="tf-anel" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#39FF14" />
          <stop offset="100%" stopColor="#0E7A3B" />
        </linearGradient>
      </defs>
      <circle cx="56" cy="56" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="11" />
      <circle
        cx="56"
        cy="56"
        r={r}
        fill="none"
        stroke="url(#tf-anel)"
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray={`${(feito / 100) * c} ${c}`}
        transform="rotate(-90 56 56)"
        style={{ filter: 'drop-shadow(0 0 6px rgba(57,255,20,0.55))' }}
      />
      <text x="56" y="56" textAnchor="middle" fontSize="24" fontWeight="900" fill="#39FF14">
        {feito}%
      </text>
      <text x="56" y="74" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="rgba(233,255,228,0.75)">
        da meta
      </text>
    </svg>
  )
}

/** Seu resumo: os extras DELE hoje e no mês, com o que ficou no bolso (não é o total da barbearia). */
function SeuResumo({ r }: { r: ReturnType<typeof resumoDoBarbeiro> }) {
  const extras = (n: number) => (n === 0 ? 'Nenhum extra ainda' : `${n} extra${n === 1 ? '' : 's'} vendido${n === 1 ? '' : 's'}`)
  const bloco = (rotulo: string, v: { vendas: number; comissao: number }) => (
    <div className="rounded-xl bg-tf-card p-3">
      <p className="text-[11px] font-black uppercase tracking-[0.14em] text-tf-suave">{rotulo}</p>
      {v.comissao > 0 || v.vendas === 0 ? (
        <>
          <p className="mt-0.5 text-2xl font-black leading-tight text-[#0E7A3B]">{reaisC(v.comissao)}</p>
          <p className="text-xs font-bold text-tf-suave">{v.vendas === 0 ? extras(0) : `no seu bolso · ${extras(v.vendas)}`}</p>
        </>
      ) : (
        <p className="mt-0.5 text-2xl font-black leading-tight text-[#0E7A3B]">{extras(v.vendas)}</p>
      )}
    </div>
  )
  return (
    <div className="mx-3 mt-2" aria-label="Seu resumo de vendas">
      <div className="grid grid-cols-2 gap-2">
        {bloco('Seu dia hoje', r.hoje)}
        {bloco('Seu mês', r.mes)}
      </div>
    </div>
  )
}

/** Quanto ele já ganhou em extras no mês (valor de cada venda) e quanto falta para a meta. */
function Dinheiro({ d }: { d: NonNullable<PlanoTela['dinheiro']> }) {
  const nivel = nivelPorId(d.nivel)
  const pct = d.meta ? Math.min(100, Math.round((d.ganho / d.meta) * 100)) : 0
  const porDia = d.diasRestantes ? d.faltamVendas / d.diasRestantes : 0
  const batida = (d.ganho >= d.meta && d.meta > 0) || d.faltamVendas === 0
  return (
    <div className="mx-3 mt-2 rounded-2xl p-4 text-white" style={{ background: 'radial-gradient(circle at 20% 30%, #12451a 0%, #0a2410 55%, #06120a 100%)' }}>
      <div className="flex items-center gap-4">
        <Anel pct={pct} />
        <div className="min-w-0">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#b9ffb0]">Sua meta do mês</p>
          <p className="mt-0.5 text-3xl font-black leading-tight" style={{ color: NEON, textShadow: '0 0 14px rgba(57,255,20,0.45)' }}>
            {real(d.ganho)}
          </p>
          <p className="text-sm text-white/75">
            de {real(d.meta)}
            {nivel ? ` · ${nivel.emoji} Plano ${nivel.rotulo}` : ''}
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm font-bold">
        {batida
          ? d.faltamVendas > 0
            ? `🏆 Meta em R$ batida! Falta só o mínimo de 1 venda em ${d.faltamVendas === 1 ? '1 serviço' : `${d.faltamVendas} serviços`}.`
            : '🏆 Meta do mês batida! Tudo o que vender agora é lucro a mais.'
          : `${d.faltamVendas === 1 ? 'Falta' : 'Faltam'} ${d.faltamVendas} venda${d.faltamVendas > 1 ? 's' : ''}${porDia ? `: cerca de ${porDia < 1 ? '1 a cada ' + Math.max(2, Math.round(1 / porDia)) + ' dias' : (Math.ceil(porDia * 10) / 10).toLocaleString('pt-BR') + ' por dia'}` : ''}.`}
      </p>
      {d.bonus && <BonusMeta b={d.bonus} />}
      {d.estimado && <p className="mt-1 text-[11px] text-white/55">Vendas de antes da atualização entram com o valor estimado.</p>}
    </div>
  )
}

/** Bônus da meta do plano: o nível batido, o próximo e quanto falta de comissão. */
function BonusMeta({ b }: { b: NonNullable<NonNullable<PlanoTela['dinheiro']>['bonus']> }) {
  const pctTxt = (n: number) => `${n.toLocaleString('pt-BR')}%`
  return (
    <div className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">
      {b.atingido ? (
        <p className="font-extrabold" style={{ color: NEON }}>
          🎁 Bônus garantido: {b.atingido.premio} <span className="font-bold text-white/70">({pctTxt(b.atingido.percentual)} da meta)</span>
        </p>
      ) : (
        <p className="font-extrabold">🎁 Bônus da meta</p>
      )}
      {b.proximo && b.faltaReais !== null ? (
        <p className="text-white/85">
          Faltam <b className="text-white">{reaisC(b.faltaReais)}</b> de comissão para {b.atingido ? 'subir para ' : ''}
          <b className="text-white">{b.proximo.premio}</b> ({pctTxt(b.proximo.percentual)} da meta).
        </p>
      ) : (
        <p className="text-white/85">Você bateu o último nível. Cada venda a mais é lucro! 🔥</p>
      )}
      <p className="mt-0.5 text-[11px] text-white/55">
        Você está em {pctTxt(b.pct)} da meta · níveis: {b.niveis.map((n) => `${pctTxt(n.percentual)} → ${n.premio}`).join(' · ')}
      </p>
    </div>
  )
}
