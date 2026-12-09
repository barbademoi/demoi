'use client'

import { useEffect, useRef, useState } from 'react'
import Icone from '@/components/bm2/Icone'

interface Troca { pergunta: string; resposta: string; fontes: string[] }

const CHAVE = 'bm2-pergunte'

const TEMAS: { titulo: string; icone: 'hoje' | 'equipe' | 'metas' | 'grafico'; perguntas: string[] }[] = [
  { titulo: 'O dia e a semana', icone: 'hoje', perguntas: ['Resumo da semana em 1 minuto', 'Como foi ontem comparado à média?', 'Qual o melhor dia da semana aqui?'] },
  { titulo: 'Equipe', icone: 'equipe', perguntas: ['Quem está atrás do ritmo?', 'Quem mais cresceu este mês?', 'Quem está mais perto de subir de faixa?'] },
  { titulo: 'Metas', icone: 'metas', perguntas: ['Vamos bater a meta da casa?', 'Quanto falta por dia para o Ouro?', 'Que meta faz sentido para o mês que vem?'] },
  { titulo: 'Dinheiro na mesa', icone: 'grafico', perguntas: ['Onde está escapando dinheiro?', 'Qual o ticket médio de cada um?', 'Este mês está melhor que o anterior?'] },
]

export const SUGESTOES = [
  'Resumo da semana em 1 minuto',
  'Onde está escapando dinheiro?',
  'Quem mais cresceu este mês?',
  'Vamos bater a meta da casa?',
  'Quem está atrás do ritmo?',
  'Qual o ticket médio de cada um?',
]

/**
 * Conversa do Pergunte. A IA responde com os números que o servidor monta; o
 * histórico fica só nesta aba do navegador (some ao fechar).
 */
export default function Conversa({ ligado, inicial, restantes = null }: { ligado: boolean; inicial: string; restantes?: number | null }) {
  const [trocas, setTrocas] = useState<Troca[]>([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const fimRef = useRef<HTMLDivElement>(null)
  const jaPerguntouInicial = useRef(false)

  useEffect(() => {
    try {
      const salvo = window.sessionStorage.getItem(CHAVE)
      if (salvo) setTrocas(JSON.parse(salvo) as Troca[])
    } catch { /* sem storage: começa vazio */ }
  }, [])

  useEffect(() => {
    try { window.sessionStorage.setItem(CHAVE, JSON.stringify(trocas.slice(-12))) } catch { /* ok */ }
    fimRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [trocas, pensando])

  async function perguntar(p: string) {
    const pergunta = p.trim()
    if (pergunta.length < 3 || pensando) return
    setErro(null)
    setTexto('')
    setPensando(pergunta)
    try {
      const r = await fetch('/api/bm2/pergunta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pergunta, historico: trocas.slice(-4).map(({ pergunta: q, resposta }) => ({ pergunta: q, resposta })) }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        setErro(j.error ?? 'Não consegui responder agora.')
        setTexto(pergunta)
        return
      }
      setTrocas((t) => [...t, { pergunta, resposta: String(j.resposta ?? ''), fontes: Array.isArray(j.fontes) ? j.fontes : [] }])
    } catch {
      setErro('Sem conexão. Tente de novo.')
      setTexto(pergunta)
    } finally {
      setPensando(null)
    }
  }

  useEffect(() => {
    if (inicial && ligado && !jaPerguntouInicial.current) {
      jaPerguntouInicial.current = true
      void perguntar(inicial)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicial, ligado])

  if (!ligado) {
    return (
      <div className="px-4">
        <p className="b2-cartao p-4 text-[14px] text-b2-suave">O Pergunte ainda não está ligado nesta conta.</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-[calc(100dvh-180px)] flex-col px-4">
      <div className="flex-1 space-y-4 pb-4">
        {trocas.length === 0 && !pensando && (
          <>
            <div className="b2-cartao b2-brilho p-5">
              <span className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="brilho" tamanho={22} /></span>
              <h2 className="b2-titulo text-[18px] font-bold">Pergunte como falaria com um sócio</h2>
              <p className="mt-1 text-[14px] leading-snug text-b2-suave">
                Eu leio os mesmos números do Hoje e respondo em poucas linhas, sempre dizendo de onde tirei.
              </p>
              {restantes != null && <p className="mt-3 text-[12px] text-b2-fraco">Hoje ainda dá para fazer {restantes} {restantes === 1 ? 'pergunta' : 'perguntas'}.</p>}
            </div>

            {TEMAS.map((t) => (
              <section key={t.titulo} className="b2-cartao p-4" aria-label={t.titulo}>
                <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold">
                  <Icone nome={t.icone} tamanho={18} className="text-b2-ouro-texto" />{t.titulo}
                </h3>
                <ul className="divide-y divide-b2-borda">
                  {t.perguntas.map((q) => (
                    <li key={q}>
                      <button type="button" onClick={() => perguntar(q)} className="flex min-h-[46px] w-full items-center gap-2 py-2 text-left text-[14px]">
                        <span className="flex-1">{q}</span>
                        <Icone nome="seta" tamanho={16} className="text-b2-fraco" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            <section className="grid grid-cols-2 gap-2" aria-label="O que eu olho">
              <div className="rounded-2xl bg-b2-sup2 p-3">
                <p className="mb-1.5 text-[13px] font-semibold">O que eu olho</p>
                <ul className="space-y-1 text-[12px] leading-snug text-b2-suave">
                  <li>Lançamentos do mês</li>
                  <li>Metas e faixas de cada um</li>
                  <li>Ritmo e dias que faltam</li>
                  <li>Os últimos meses de cada um</li>
                </ul>
              </div>
              <div className="rounded-2xl bg-b2-sup2 p-3">
                <p className="mb-1.5 text-[13px] font-semibold">O que eu não faço</p>
                <ul className="space-y-1 text-[12px] leading-snug text-b2-suave">
                  <li>Não calculo comissão</li>
                  <li>Não invento número</li>
                  <li>Não mudo nada no app</li>
                  <li>A conversa some ao fechar</li>
                </ul>
              </div>
            </section>
          </>
        )}

        {trocas.map((t, i) => (
          <div key={i} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-b2-ouro px-4 py-2.5 text-[15px] text-b2-sobre-ouro">{t.pergunta}</p>
            <div className="b2-cartao max-w-[92%] rounded-bl-md p-4">
              <p className="whitespace-pre-line text-[15px] leading-relaxed">{t.resposta}</p>
              {t.fontes.length > 0 && (
                <p className="mt-3 border-t border-b2-borda pt-2 text-[12px] text-b2-fraco">
                  De onde veio: {t.fontes.join(' · ')}
                </p>
              )}
            </div>
          </div>
        ))}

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
        <div ref={fimRef} />
      </div>

      <div className="sticky bottom-[calc(88px+env(safe-area-inset-bottom,0px))] z-30 -mx-4 space-y-2 bg-b2-fundo/90 px-4 pb-2 pt-2 backdrop-blur">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {SUGESTOES.map((s) => (
            <button key={s} type="button" disabled={!!pensando} onClick={() => perguntar(s)}
              className="shrink-0 rounded-full border border-b2-borda bg-b2-sup px-3 py-1.5 text-[13px] text-b2-texto disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void perguntar(texto) }}>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={500}
            placeholder="Ex.: quanto falta para o Pedro bater o ouro?"
            aria-label="Sua pergunta"
            className="b2-campo flex-1 text-[15px]"
          />
          <button type="submit" className="b2-botao aspect-square !px-0" style={{ width: 48 }} disabled={!!pensando || texto.trim().length < 3} aria-label="Perguntar">
            <Icone nome="enviar" tamanho={20} />
          </button>
        </form>
        {trocas.length > 0 && (
          <button type="button" className="text-[12px] text-b2-fraco underline underline-offset-2" onClick={() => { setTrocas([]); setErro(null) }}>
            Limpar conversa
          </button>
        )}
      </div>
    </div>
  )
}
