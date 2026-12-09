'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { marcarOcorrenciaCiente, enviarMensagemBarbeiro, marcarMensagemLidaBarbeiro } from '@/app/b/[codigo]/conduta-actions'
import Icone from '@/components/bm2/Icone'
import { dataCurta } from '@/lib/bm2/formato'
import type { DadosRecados } from '@/lib/bm2/ferramentas'

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export default function RecadosV2({ codigo, dados, cicloLabel }: { codigo: string; dados: DadosRecados; cicloLabel: string }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [cientes, setCientes] = useState<Set<string>>(() => new Set())
  const [lidas, setLidas] = useState<Set<string>>(() => new Set())
  const [texto, setTexto] = useState('')
  const [anonima, setAnonima] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const threadIdentificada = dados.mensagens.find((m) => !m.anonima)?.threadId

  function ciente(id: string) {
    setCientes((p) => new Set(p).add(id))
    iniciar(async () => { await marcarOcorrenciaCiente(codigo, id); router.refresh() })
  }
  function ler(id: string) {
    setLidas((p) => new Set(p).add(id))
    iniciar(async () => { await marcarMensagemLidaBarbeiro(codigo, id); router.refresh() })
  }
  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const corpo = texto.trim()
    if (!corpo) return
    setErro(null)
    iniciar(async () => {
      const r = await enviarMensagemBarbeiro({ linkCodigo: codigo, corpo, anonima, threadId: anonima ? undefined : threadIdentificada })
      if (r?.error) { setErro(r.error); return }
      setTexto('')
      setAnonima(false)
      router.refresh()
    })
  }

  return (
    <div className="space-y-4 px-4">
      <section className="b2-cartao p-4" aria-labelledby="t-mensagens">
        <h2 id="t-mensagens" className="text-[15px] font-bold">Conversa com o dono</h2>
        <p className="mt-0.5 text-[12px] text-b2-suave">Só vocês dois veem.</p>
        {dados.mensagens.length > 0 && (
          <ul className="mt-3 space-y-2">
            {dados.mensagens.map((m) => {
              const meu = m.autor === 'barbeiro'
              const naoLida = !meu && !m.lidaEm && !lidas.has(m.id)
              return (
                <li key={m.id} className={`flex ${meu ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${meu ? 'rounded-br-md bg-b2-ouro/15' : naoLida ? 'rounded-bl-md bg-b2-sup2 ring-1 ring-b2-alerta/50' : 'rounded-bl-md bg-b2-sup2'}`}>
                    <p className="whitespace-pre-line break-words text-[14px]">{m.corpo}</p>
                    <p className="mt-0.5 text-[11px] text-b2-suave">{meu ? (m.anonima ? 'Você (anônimo)' : 'Você') : 'Dono'} · {DATA_HORA.format(new Date(m.criadaEm))}</p>
                    {naoLida && (
                      <button type="button" onClick={() => ler(m.id)} disabled={pendente} className="mt-1.5 rounded-full bg-b2-ouro px-3 py-1.5 text-[12px] font-semibold text-b2-sobre-ouro">Marcar como lida</button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <form onSubmit={enviar} className="mt-3 space-y-2">
          <label htmlFor="recado" className="sr-only">Escreva para o dono</label>
          <textarea id="recado" value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} maxLength={1000} placeholder="Escreva para o dono…" className="b2-campo w-full resize-none" />
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={anonima} onChange={(e) => setAnonima(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--b2-ouro))]" />
            Enviar sem o meu nome
          </label>
          {anonima && <p className="rounded-xl bg-b2-sup2 px-3 py-2 text-[12px] text-b2-suave">O dono não verá seu nome e não poderá responder essa mensagem.</p>}
          {erro && <p role="alert" className="text-[13px] font-semibold text-b2-alerta-texto">{erro}</p>}
          <button type="submit" disabled={pendente || !texto.trim()} className="b2-botao w-full"><Icone nome="enviar" tamanho={18} />{pendente ? 'Enviando…' : 'Enviar'}</button>
        </form>
      </section>

      <section className="b2-cartao p-4" aria-labelledby="t-registros">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="t-registros" className="text-[15px] font-bold">Meu acompanhamento</h2>
            <p className="text-[12px] text-b2-suave">{cicloLabel} · só você vê, não conta para meta nem ranking</p>
          </div>
          <span className={`b2-num text-[26px] font-extrabold ${dados.saldo < 0 ? 'text-b2-alerta-texto' : dados.saldo > 0 ? 'text-b2-bom-texto' : 'text-b2-suave'}`}>
            {dados.saldo > 0 ? '+' : ''}{dados.saldo}
          </span>
        </div>
        {dados.ocorrencias.length === 0 ? (
          <p className="mt-3 text-[14px] text-b2-suave">Nenhum registro neste mês.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {dados.ocorrencias.map((o) => {
              const vista = !!o.cienteEm || cientes.has(o.id)
              return (
                <li key={o.id} className={`rounded-xl p-3 ${vista ? 'bg-b2-sup2' : 'bg-b2-sup2 ring-1 ring-b2-alerta/50'}`}>
                  <div className="flex items-center gap-3">
                    <span className="w-12 shrink-0 text-[12px] text-b2-suave">{dataCurta(o.data)}</span>
                    <p className="min-w-0 flex-1 text-[14px]">{o.descricao ?? 'Registro'}</p>
                    <span className={`b2-num text-[16px] font-bold ${o.valor < 0 ? 'text-b2-alerta-texto' : 'text-b2-bom-texto'}`}>{o.valor > 0 ? '+' : ''}{o.valor}</span>
                  </div>
                  {o.observacao && <p className="mt-1.5 whitespace-pre-line pl-[60px] text-[13px] text-b2-suave">{o.observacao}</p>}
                  <div className="mt-2 pl-[60px]">
                    {vista ? (
                      <p className="text-[12px] text-b2-suave">{o.cienteEm ? `Ciência em ${DATA_HORA.format(new Date(o.cienteEm))}` : 'Ciência registrada'}</p>
                    ) : (
                      <button type="button" onClick={() => ciente(o.id)} disabled={pendente} className="rounded-full bg-b2-ouro px-3 py-2 text-[13px] font-semibold text-b2-sobre-ouro">Li e estou ciente</button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-3 text-[12px] text-b2-fraco">&ldquo;Li e estou ciente&rdquo; quer dizer que você viu o registro, não que concorda com ele.</p>
      </section>
    </div>
  )
}
