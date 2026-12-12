'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Icone from '@/components/bm2/Icone'
import CartaoMensagem, { type DadosCartao } from '@/components/bm2/CartaoMensagem'
import { gerarHoje, executarAcao } from './acoes'
import type { AcaoMensagem } from '@/lib/bm2/gerente'

/** Botão que executa a ação no servidor e devolve o resultado para o cartão. */
function BotaoAcao({ a, id, aoConcluir }: { a: AcaoMensagem; id: string; aoConcluir: (resultado: string, acoes?: AcaoMensagem[]) => void }) {
  const [rodando, comecar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        className={`${a.principal ? 'b2-botao' : 'b2-botao-2'} !min-h-[42px] !text-[14px]`}
        disabled={rodando}
        onClick={() => comecar(async () => {
          setErro(null)
          const r = await executarAcao(id, a.acao!)
          if (r.ok) aoConcluir(r.resultado, r.acoes)
          else setErro(r.erro)
        })}
      >
        {rodando ? 'Salvando…' : a.rotulo}
      </button>
      {erro && <span role="alert" className="text-[12px] text-b2-alerta-texto">{erro}</span>}
    </span>
  )
}

export interface ItemFeed extends DadosCartao {
  dados: Record<string, unknown> | null
}

const SUGESTOES = [
  'Como foi ontem?',
  'Quem está atrás do ritmo?',
  'Vamos bater a meta da casa?',
  'Onde está escapando dinheiro?',
  'Quem mais cresceu este mês?',
]

// ── voz do navegador (o mesmo do Lançar) ──
interface ResultadoVoz { isFinal: boolean; 0: { transcript: string } }
interface EventoVoz { resultIndex: number; results: ArrayLike<ResultadoVoz> }
interface Reconhecedor {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((e: EventoVoz) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void
}
type ConstrutorVoz = new () => Reconhecedor
function construtorDeVoz(): ConstrutorVoz | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: ConstrutorVoz; webkitSpeechRecognition?: ConstrutorVoz }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function diaDe(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
}

function rotuloDia(dia: string, hoje: string): string {
  if (dia === hoje) return 'Hoje'
  const ontem = new Date(`${hoje}T12:00:00`)
  ontem.setDate(ontem.getDate() - 1)
  if (dia === diaDe(ontem.toISOString())) return 'Ontem'
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date(`${dia}T12:00:00`))
}

function ouvir(texto: string) {
  try {
    const s = window.speechSynthesis
    if (!s) return
    s.cancel()
    const u = new SpeechSynthesisUtterance(texto)
    u.lang = 'pt-BR'
    u.rate = 1.05
    const voz = s.getVoices().find((v) => v.lang?.toLowerCase().startsWith('pt'))
    if (voz) u.voice = voz
    s.speak(u)
  } catch { /* sem voz: nada */ }
}

export default function Feed({
  inicial,
  naoLidasAntes,
  temHoje,
  diaAberto,
  ligado,
  restantes,
}: {
  inicial: ItemFeed[]
  naoLidasAntes: string[]
  temHoje: boolean
  diaAberto: boolean
  ligado: boolean
  restantes: number | null
}) {
  const router = useRouter()
  const [itens, setItens] = useState<ItemFeed[]>(inicial)
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ouvindo, setOuvindo] = useState(false)
  const [temVoz, setTemVoz] = useState(false)
  const [gerando, comecarGerar] = useTransition()
  const reconhecedor = useRef<Reconhecedor | null>(null)
  const finalRef = useRef('')
  const fimRef = useRef<HTMLDivElement>(null)
  const novas = new Set(naoLidasAntes)

  useEffect(() => { setItens(inicial) }, [inicial])
  useEffect(() => { setTemVoz(!!construtorDeVoz()) ; return () => reconhecedor.current?.stop() }, [])
  useEffect(() => {
    // abre no fim da conversa, como um chat (ou na âncora #perguntar)
    fimRef.current?.scrollIntoView({ block: 'end' })
  }, [itens.length, pensando])

  const hoje = diaDe(new Date().toISOString())

  async function perguntar(p: string) {
    const pergunta = p.trim()
    if (pergunta.length < 3 || pensando) return
    reconhecedor.current?.stop()
    setErro(null)
    setTexto('')
    setPensando(pergunta)
    const historico: { pergunta: string; resposta: string }[] = []
    for (let i = 0; i < itens.length - 1; i++) {
      if (itens[i].tipo === 'pergunta' && itens[i + 1].tipo === 'resposta') historico.push({ pergunta: itens[i].corpo, resposta: itens[i + 1].corpo })
    }
    try {
      const r = await fetch('/api/bm2/pergunta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pergunta, historico: historico.slice(-4), gerente: true }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        setErro(j.error ?? 'Não consegui responder agora.')
        setTexto(pergunta)
        return
      }
      const agora = new Date().toISOString()
      const fontes = Array.isArray(j.fontes) ? (j.fontes as string[]) : []
      setItens((xs) => [
        ...xs,
        { id: `p-${agora}`, tipo: 'pergunta', titulo: pergunta, corpo: pergunta, blocos: [], acoes: [], criada_em: agora, lida_em: agora, dados: null },
        { id: `r-${agora}`, tipo: 'resposta', titulo: 'Resposta', corpo: String(j.resposta ?? ''), blocos: [], acoes: [], criada_em: agora, lida_em: agora, dados: { fontes } },
      ])
    } catch {
      setErro('Sem conexão. Tente de novo.')
      setTexto(pergunta)
    } finally {
      setPensando(null)
    }
  }

  function alternarMicrofone() {
    setErro(null)
    if (ouvindo) { reconhecedor.current?.stop(); return }
    const C = construtorDeVoz()
    if (!C) return
    const r = new C()
    r.lang = 'pt-BR'
    r.continuous = true
    r.interimResults = true
    finalRef.current = texto ? `${texto.trim()} ` : ''
    r.onresult = (e) => {
      let parcial = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) finalRef.current += `${res[0].transcript} `
        else parcial += res[0].transcript
      }
      setTexto(`${finalRef.current}${parcial}`.replace(/\s+/g, ' ').trimStart())
    }
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setErro('O navegador não deixou usar o microfone. Libere nas configurações ou use o microfone do teclado.')
      else if (e.error !== 'no-speech' && e.error !== 'aborted') setErro('O microfone parou. Toque de novo para continuar.')
    }
    r.onend = () => setOuvindo(false)
    reconhecedor.current = r
    try { r.start(); setOuvindo(true) } catch { setErro('Não deu para abrir o microfone agora.') }
  }

  function gerar() {
    setErro(null)
    comecarGerar(async () => {
      const r = await gerarHoje()
      if (!r.ok) setErro(r.erro)
      else if (r.novas === 0) setErro('Não há mensagem nova para hoje: lance os números de ontem e tente de novo.')
      router.refresh()
    })
  }

  // agrupa por dia
  const grupos: { dia: string; itens: ItemFeed[] }[] = []
  for (const m of itens) {
    const d = diaDe(m.criada_em)
    const g = grupos[grupos.length - 1]
    if (g && g.dia === d) g.itens.push(m)
    else grupos.push({ dia: d, itens: [m] })
  }

  return (
    <div className="flex min-h-[calc(100dvh-180px)] flex-col px-4">
      <div className="flex-1 space-y-4 pb-4">
        {itens.length === 0 && (
          <div className="b2-cartao b2-brilho p-5">
            <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="brilho" tamanho={22} /></span>
            <h2 className="b2-titulo text-[18px] font-bold">Seu gerente fala com você aqui</h2>
            <p className="mt-1 text-[14px] leading-snug text-b2-suave">
              Todo dia de trabalho, às 9h, chega o resumo de ontem, o ritmo do mês, quem está na frente, quem está atrás e uma sugestão para o dia.
              Na segunda, as 3 prioridades da semana. Cada barbeiro recebe os números dele e a missão do dia.
            </p>
          </div>
        )}

        {grupos.map((g) => (
          <section key={g.dia} className="space-y-3" aria-label={rotuloDia(g.dia, hoje)}>
            <p className="text-center text-[12px] font-semibold uppercase tracking-wide text-b2-fraco first-letter:uppercase">{rotuloDia(g.dia, hoje)}</p>
            {g.itens.map((m) => {
              if (m.tipo === 'pergunta') {
                return <p key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-b2-ouro px-4 py-2.5 text-[15px] text-b2-sobre-ouro">{m.corpo}</p>
              }
              if (m.tipo === 'resposta') {
                const fontes = Array.isArray(m.dados?.fontes) ? (m.dados!.fontes as string[]) : []
                return (
                  <div key={m.id} className="b2-cartao max-w-[92%] rounded-bl-md p-4">
                    <p className="whitespace-pre-line text-[15px] leading-relaxed">{m.corpo}</p>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-b2-borda pt-2">
                      <p className="text-[12px] text-b2-fraco">{fontes.length > 0 ? `De onde veio: ${fontes.join(' · ')}` : 'Com os números do mês'}</p>
                      <button type="button" onClick={() => ouvir(m.corpo)} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-b2-sup2 px-3 py-1.5 text-[12px] font-semibold" aria-label="Ouvir a resposta">
                        <Icone nome="microfone" tamanho={14} />Ouvir
                      </button>
                    </div>
                  </div>
                )
              }
              return (
                <CartaoMensagem
                  key={m.id}
                  m={m}
                  nova={novas.has(m.id)}
                  renderAcao={(a) => (
                    <BotaoAcao
                      a={a}
                      id={m.id}
                      aoConcluir={(resultado, acoes) => {
                        const agora = new Date().toISOString()
                        setItens((xs) => xs.map((x) => (x.id === m.id ? { ...x, resolvida_em: agora, resultado, acoes: acoes ?? x.acoes } : x)))
                        router.refresh()
                      }}
                    />
                  )}
                />
              )
            })}
          </section>
        ))}

        {!temHoje && diaAberto && (
          <div className="b2-cartao flex flex-col items-start gap-3 p-4">
            <p className="text-[14px] text-b2-suave">A mensagem de hoje sai às 9h. Quer ver agora, com os números lançados até aqui?</p>
            <button type="button" className="b2-botao" onClick={gerar} disabled={gerando}>
              {gerando ? 'Gerando…' : 'Gerar as mensagens de hoje'}
            </button>
          </div>
        )}

        {pensando && (
          <div className="space-y-2" aria-live="polite">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-b2-ouro px-4 py-2.5 text-[15px] text-b2-sobre-ouro">{pensando}</p>
            <div className="b2-cartao flex w-fit items-center gap-2 p-4 text-[14px] text-b2-suave">
              <span className="b2-girar inline-block h-4 w-4 rounded-full border-2 border-b2-ouro border-t-transparent" aria-hidden />
              Olhando os números…
            </div>
          </div>
        )}

        {erro && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-b2-alerta/15 px-3 py-2.5 text-[14px] text-b2-alerta-texto">
            <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0" />{erro}
          </p>
        )}
        <div ref={fimRef} id="perguntar" />
      </div>

      {ligado && (
        <div className="sticky bottom-[calc(88px+env(safe-area-inset-bottom,0px))] z-30 -mx-4 space-y-2 bg-b2-fundo/90 px-4 pb-2 pt-2 backdrop-blur lg:bottom-0">
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {SUGESTOES.map((s) => (
              <button key={s} type="button" disabled={!!pensando} onClick={() => perguntar(s)}
                className="shrink-0 rounded-full border border-b2-borda bg-b2-sup px-3 py-1.5 text-[13px] text-b2-texto disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void perguntar(texto) }}>
            {temVoz && (
              <button type="button" onClick={alternarMicrofone} aria-pressed={ouvindo} aria-label={ouvindo ? 'Parar de ouvir' : 'Perguntar falando'}
                className={`grid shrink-0 place-items-center rounded-xl ${ouvindo ? 'b2-pulsar bg-b2-alerta text-white' : 'bg-b2-sup2 text-b2-texto'}`} style={{ width: 48, height: 48 }}>
                <Icone nome="microfone" tamanho={20} />
              </button>
            )}
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={500}
              placeholder={ouvindo ? 'Ouvindo…' : 'Pergunte ao seu gerente'}
              aria-label="Sua pergunta"
              className="b2-campo min-w-0 flex-1 text-[15px]"
            />
            <button type="submit" className="b2-botao aspect-square !px-0" style={{ width: 48 }} disabled={!!pensando || texto.trim().length < 3} aria-label="Perguntar">
              <Icone nome="enviar" tamanho={20} />
            </button>
          </form>
          {restantes != null && <p className="text-[12px] text-b2-fraco">Hoje ainda dá para fazer {restantes} {restantes === 1 ? 'pergunta' : 'perguntas'}.</p>}
        </div>
      )}
    </div>
  )
}
