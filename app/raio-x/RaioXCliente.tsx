'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import Icone from '@/components/bm2/Icone'
import { reais, pct } from '@/lib/bm2/formato'
import type { RaioX } from '@/lib/bm2/raioX'

/** Uns 3,2 MB de arquivo (o corpo do pedido vai em base64). */
const MAX_BYTES = 3_200_000

type Estado =
  | { fase: 'inicio' }
  | { fase: 'lendo'; nome: string }
  | { fase: 'erro'; msg: string; whatsapp: boolean }
  | { fase: 'pronto'; raio: RaioX }

function paraBase64(arquivo: File): Promise<string> {
  return new Promise((ok, falha) => {
    const leitor = new FileReader()
    leitor.onload = () => ok(String(leitor.result ?? '').replace(/^data:[^,]*,/, ''))
    leitor.onerror = () => falha(leitor.error)
    leitor.readAsDataURL(arquivo)
  })
}

function linkZap(base: string, texto: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}text=${encodeURIComponent(texto)}`
}

export default function RaioXCliente({ whatsapp }: { whatsapp: string }) {
  const [estado, setEstado] = useState<Estado>({ fase: 'inicio' })
  const entrada = useRef<HTMLInputElement>(null)

  async function enviar(arquivo: File | undefined) {
    if (!arquivo) return
    if (arquivo.size > MAX_BYTES) {
      setEstado({ fase: 'erro', msg: 'O arquivo passa de 3 MB. Exporte em Excel ou CSV (fica bem menor), ou um período menor.', whatsapp: false })
      return
    }
    setEstado({ fase: 'lendo', nome: arquivo.name })
    try {
      const base64 = await paraBase64(arquivo)
      const r = await fetch('/api/raio-x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ arquivo: { base64 } }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.raio) {
        setEstado({ fase: 'erro', msg: j.error || 'Não deu para ler este arquivo. Tente de novo.', whatsapp: !!j.whatsapp })
        return
      }
      setEstado({ fase: 'pronto', raio: j.raio as RaioX })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setEstado({ fase: 'erro', msg: 'A internet caiu no meio do envio. Tente de novo.', whatsapp: false })
    } finally {
      if (entrada.current) entrada.current.value = ''
    }
  }

  const escolher = () => entrada.current?.click()
  const input = (
    <input
      ref={entrada}
      type="file"
      accept=".pdf,.xlsx,.xls,.csv,.html,.htm,.txt"
      className="hidden"
      onChange={(e) => enviar(e.target.files?.[0])}
    />
  )

  if (estado.fase === 'pronto') {
    return (
      <>
        {input}
        <Resultado raio={estado.raio} whatsapp={whatsapp} deNovo={() => { setEstado({ fase: 'inicio' }); setTimeout(escolher, 0) }} />
      </>
    )
  }

  return (
    <section className="space-y-4">
      {input}
      <div className="b2-cartao space-y-4 p-5 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl b2-metal-fundo text-[rgb(var(--b2-sobre-ouro))]">
          <Icone nome="arquivo" tamanho={26} />
        </span>
        {estado.fase === 'lendo' ? (
          <div className="space-y-2" role="status" aria-live="polite">
            <p className="b2-titulo text-[20px] font-extrabold">Lendo o relatório…</p>
            <p className="text-[14px] text-suave">{estado.nome}</p>
            <div className="mx-auto h-1.5 w-40 overflow-hidden rounded-full bg-[rgb(var(--b2-fio)/0.08)]">
              <div className="h-full w-1/2 animate-pulse rounded-full b2-enche" />
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <p className="b2-titulo text-[20px] font-extrabold">Suba o relatório do mês</p>
              <p className="text-[14px] leading-relaxed text-suave">
                O de faturamento, de atendimentos ou de comissões com o valor de cada serviço. PDF, Excel ou CSV, até 3 MB.
              </p>
            </div>
            <button type="button" onClick={escolher} className="b2-botao w-full sm:w-auto">
              <Icone nome="arquivo" tamanho={18} /> Escolher o arquivo
            </button>
          </>
        )}
      </div>

      {estado.fase === 'erro' && (
        <div role="alert" className="b2-cartao space-y-3 border-l-4 border-l-[rgb(var(--b2-alerta))] p-4">
          <p className="flex items-start gap-2 text-[14px] leading-relaxed">
            <Icone nome="alerta" tamanho={18} className="mt-0.5 shrink-0 text-[rgb(var(--b2-alerta-texto))]" />
            <span>{estado.msg}</span>
          </p>
          {estado.whatsapp && (
            <a
              href={linkZap(whatsapp, 'Oi! Tentei fazer o raio-x grátis da minha barbearia e o arquivo não leu. Posso mandar por aqui?')}
              target="_blank"
              rel="noopener noreferrer"
              className="b2-botao-2 w-full"
            >
              <Icone nome="conversa" tamanho={18} /> Mandar o arquivo no WhatsApp
            </a>
          )}
        </div>
      )}

      <ul className="grid gap-3 sm:grid-cols-3">
        {[
          { icone: 'cadeado' as const, t: 'Nada fica guardado', d: 'O arquivo é lido na hora e descartado. Sem cadastro.' },
          { icone: 'relogio' as const, t: 'Em 1 minuto', d: 'Exporte do sistema, suba aqui e veja o resultado.' },
          { icone: 'dinheiro' as const, t: 'Sem calcular comissão', d: 'Só faturamento, ticket, produtos e clube.' },
        ].map((x) => (
          <li key={x.t} className="b2-cartao flex gap-3 p-4">
            <Icone nome={x.icone} tamanho={20} className="mt-0.5 shrink-0 text-ouro-texto" />
            <span>
              <span className="block text-[14px] font-bold">{x.t}</span>
              <span className="block text-[13px] leading-snug text-suave">{x.d}</span>
            </span>
          </li>
        ))}
      </ul>

      <details className="b2-cartao p-4 text-[14px]">
        <summary className="cursor-pointer font-bold">Onde acho esse relatório?</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-relaxed text-suave">
          <li><strong className="text-[rgb(var(--b2-texto))]">Agenda Serviço:</strong> Relatórios → Faturamento total → escolha o mês → baixar PDF.</li>
          <li><strong className="text-[rgb(var(--b2-texto))]">AppBarber, Cash Barber, Trinks e outros:</strong> o relatório de atendimentos ou de faturamento por profissional, com o valor de cada serviço. O de comissões sozinho não basta.</li>
          <li>Se o sistema exportar em Excel ou CSV, prefira: é mais leve e lê melhor.</li>
        </ul>
      </details>
    </section>
  )
}

function Resultado({ raio, whatsapp, deNovo }: { raio: RaioX; whatsapp: string; deNovo: () => void }) {
  const t = raio.total
  const maior = Math.max(1, ...raio.barbeiros.map((b) => b.faturamento))
  // Período curto ou longo: mostra também quanto dá num mês de 26 dias de trabalho.
  const porMes = raio.dias > 0 && (raio.dias < 20 || raio.dias > 35) ? Math.round(((raio.mesa.total / raio.dias) * 26) / 10) * 10 : null
  const kpis: Array<{ rotulo: string; valor: string }> = [
    { rotulo: 'Faturamento', valor: reais(t.faturamento) },
    { rotulo: 'Atendimentos', valor: t.atendimentos.toLocaleString('pt-BR') },
    { rotulo: 'Ticket médio', valor: t.ticket != null ? reais(t.ticket) : '—' },
    { rotulo: 'Produtos', valor: t.faturamento > 0 ? `${reais(t.produtos)} (${pct((t.produtos / t.faturamento) * 100)})` : reais(t.produtos) },
  ]
  if (t.clube > 0 && t.atendimentos > 0) kpis.push({ rotulo: 'Visitas do clube', valor: pct((t.clube / t.atendimentos) * 100) })
  if (t.clientes != null) kpis.push({ rotulo: 'Clientes diferentes', valor: t.clientes.toLocaleString('pt-BR') })

  return (
    <section className="space-y-4" aria-live="polite">
      <div className="b2-cartao b2-brilho overflow-hidden p-5 text-center">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-suave">Dinheiro na mesa no período</p>
        <p className="b2-num b2-metal mt-1 text-[48px] font-extrabold leading-none sm:text-[56px]">{reais(raio.mesa.total)}</p>
        <p className="mt-2 text-[14px] text-suave">
          {raio.periodo ? `${raio.periodo} · ` : ''}{raio.dias} {raio.dias === 1 ? 'dia' : 'dias'} com movimento · {raio.barbeiros.length} {raio.barbeiros.length === 1 ? 'barbeiro' : 'barbeiros'}
        </p>
        {raio.mesa.total > 0 && (
          <p className="mx-auto mt-3 max-w-[460px] text-[14px] leading-relaxed">
            É o que entraria se cada barbeiro tivesse o ticket e a venda de produto da média da equipe.
            {porMes != null && (
              <>
                {' '}Num mês inteiro, dá uns <strong className="text-ouro-texto">{reais(porMes)}</strong>.
              </>
            )}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.rotulo} className="b2-cartao p-4">
            <p className="text-[12px] font-bold uppercase tracking-wide text-suave">{k.rotulo}</p>
            <p className="b2-num mt-1 text-[20px] font-extrabold leading-tight">{k.valor}</p>
          </div>
        ))}
      </div>

      {raio.mesa.linhas.length > 0 && (
        <div className="b2-cartao space-y-3 p-5">
          <h2 className="b2-titulo text-[18px] font-extrabold">Onde está o dinheiro</h2>
          <ul className="space-y-2">
            {raio.mesa.linhas.map((l) => (
              <li key={l} className="flex gap-2 text-[14px] leading-relaxed">
                <Icone nome="dinheiro" tamanho={16} className="mt-1 shrink-0 text-ouro-texto" />
                <span>{l}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="b2-cartao space-y-3 p-5">
        <h2 className="b2-titulo text-[18px] font-extrabold">Cada barbeiro</h2>
        <ul className="space-y-3">
          {raio.barbeiros.map((b) => (
            <li key={b.nome} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="min-w-0 truncate font-bold">{b.nome}</span>
                <span className="b2-num shrink-0 font-extrabold">{reais(b.faturamento)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[rgb(var(--b2-fio)/0.08)]" aria-hidden>
                <div className="h-full rounded-full b2-enche-x" style={{ width: `${Math.max(2, (b.faturamento / maior) * 100)}%` }} />
              </div>
              <p className="text-[12px] text-suave">
                {b.atendimentos} atendimentos · ticket {b.ticket != null ? reais(b.ticket) : '—'}
                {b.produtos > 0 ? ` · produtos ${reais(b.produtos)}` : ' · sem produto'}
              </p>
            </li>
          ))}
        </ul>
      </div>

      {raio.sinais.length > 0 && (
        <div className="b2-cartao space-y-3 p-5">
          <h2 className="b2-titulo text-[18px] font-extrabold">O que mais chama atenção</h2>
          <ul className="space-y-2">
            {raio.sinais.map((s) => (
              <li key={s} className="flex gap-2 text-[14px] leading-relaxed">
                <Icone nome="brilho" tamanho={16} className="mt-1 shrink-0 text-ouro-texto" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="b2-cartao space-y-3 p-5 text-center">
        <p className="b2-titulo text-[20px] font-extrabold">O BarberMeta faz isso todo mês, sozinho</p>
        <p className="mx-auto max-w-[480px] text-[14px] leading-relaxed text-suave">
          Metas de cada barbeiro, campanha de pontos, ranking no celular da equipe e o gerente que avisa onde está o dinheiro antes do mês acabar.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Link href="/comprar" className="b2-botao">
            <Icone nome="foguete" tamanho={18} /> Quero o BarberMeta
          </Link>
          <a
            href={linkZap(whatsapp, `Oi! Fiz o raio-x grátis e deu ${reais(raio.mesa.total)} na mesa. Quero entender o BarberMeta.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="b2-botao-2"
          >
            <Icone nome="conversa" tamanho={18} /> Tirar dúvida no WhatsApp
          </a>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2 text-center">
        <button type="button" onClick={deNovo} className="b2-botao-2">
          <Icone nome="atualizar" tamanho={18} /> Fazer outro raio-x
        </button>
        <p className="flex items-center gap-1.5 text-[12px] text-suave">
          <Icone nome="cadeado" tamanho={14} /> O arquivo foi lido e descartado. Nada foi guardado.
        </p>
      </div>
    </section>
  )
}
