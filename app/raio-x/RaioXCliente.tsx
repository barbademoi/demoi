'use client'

import { useRef, useState } from 'react'
import Icone from '@/components/bm2/Icone'
import { reais, pct } from '@/lib/bm2/formato'
import type { RaioX } from '@/lib/bm2/raioX'
import type { NomeIcone } from '@/components/bm2/Icone'

type Ferramenta = { icone: NomeIcone; titulo: string; texto: string }

/** Tudo o que vem na assinatura do BarberMeta 2.0. */
const TUDO: { grupo: string; itens: Ferramenta[] }[] = [
  {
    grupo: 'Equipe batendo meta',
    itens: [
      { icone: 'metas', titulo: 'Metas e ranking', texto: 'Bronze, prata e ouro no celular de cada barbeiro, com quanto falta por dia e o ranking ao vivo.' },
      { icone: 'trofeu', titulo: 'Campanha de pontos', texto: 'Serviços e produtos valem pontos, e quem mais pontua leva o prêmio que você escolher.' },
      { icone: 'nivel', titulo: 'Níveis, missões e medalhas', texto: 'O barbeiro sobe de nível, cumpre a missão do dia e coleciona conquistas.' },
      { icone: 'tv', titulo: 'Modo TV', texto: 'O ranking da equipe na TV da barbearia, atualizando sozinho.' },
    ],
  },
  {
    grupo: 'Vender mais',
    itens: [
      { icone: 'foguete', titulo: 'Turbo de Vendas', texto: 'Lembrete do que oferecer, "vendi" com um toque e os pontos da campanha subindo sozinhos.' },
      { icone: 'presente', titulo: 'Feedback Premiado e Brindoleta', texto: 'Mais avaliações no Google e brindes que trazem o cliente de volta.' },
    ],
  },
  {
    grupo: 'Sem perder tempo lançando',
    itens: [
      { icone: 'arquivo', titulo: 'Lança pelo seu sistema', texto: 'Suba o PDF ou o Excel do sistema que você já usa, um print ou um áudio: o BarberMeta preenche tudo.' },
      { icone: 'ok', titulo: 'Vendas conferidas sozinhas', texto: 'As vendas de cada barbeiro são conferidas com o relatório: o que falta entra, o que sobra sai.' },
      { icone: 'sino', titulo: 'Avisos no celular', texto: 'Cada barbeiro recebe os pontos e as vendas dele, sem precisar perguntar para você.' },
    ],
  },
  {
    grupo: 'Gestão na palma da mão',
    itens: [
      { icone: 'brilho', titulo: 'Gerente com IA', texto: 'Pergunte o que quiser sobre a barbearia e receba toda segunda o diagnóstico da semana.' },
      { icone: 'grafico', titulo: 'Meta sugerida e simulador', texto: 'A meta do mês já vem calculada, e você vê o que muda subindo o ticket ou os atendimentos.' },
      { icone: 'dinheiro', titulo: 'Financeiro', texto: 'Contas a pagar e a receber, caixa e vales no mesmo lugar das metas.' },
      { icone: 'missao', titulo: 'Tarefas da equipe', texto: 'A rotina da barbearia com horário, lembrete e prova com foto.' },
      { icone: 'filme', titulo: 'Retrospectiva e stories', texto: 'O mês da equipe em telas prontas para postar.' },
    ],
  },
]

/** Selo de metal com o ícone da ferramenta. */
function Selo({ icone, tamanho = 32 }: { icone: NomeIcone; tamanho?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-[9px] b2-metal-fundo text-[rgb(var(--b2-sobre-ouro))]"
      style={{ width: tamanho, height: tamanho }}
    >
      <Icone nome={icone} tamanho={Math.round(tamanho * 0.56)} />
    </span>
  )
}

/** "R$ 420" sem quebrar a linha no meio. */
const semQuebra = (t: string) => t.replace(/R\$ /g, 'R$\u00a0')

/** Uns 4,3 MB por arquivo (cada arquivo vai num pedido próprio). */
const MAX_BYTES = 4_300_000
/** Até 4 relatórios de uma vez (uns 3 meses, com folga). */
const MAX_ARQUIVOS = 4

type Estado =
  | { fase: 'inicio' }
  | { fase: 'lendo'; nomes: string[]; atual: number }
  | { fase: 'erro'; msg: string; whatsapp: boolean }
  | { fase: 'pronto'; raio: RaioX; avisos: string[] }

function linkZap(base: string, texto: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}text=${encodeURIComponent(texto)}`
}

export default function RaioXCliente({ whatsapp }: { whatsapp: string }) {
  const [estado, setEstado] = useState<Estado>({ fase: 'inicio' })
  const entrada = useRef<HTMLInputElement>(null)

  async function enviar(lista: FileList | null) {
    const arquivos = Array.from(lista ?? [])
    if (entrada.current) entrada.current.value = ''
    if (arquivos.length === 0) return
    if (arquivos.length > MAX_ARQUIVOS) {
      setEstado({ fase: 'erro', msg: `Escolha até ${MAX_ARQUIVOS} relatórios de uma vez (por exemplo, um de cada mês dos últimos 3 meses).`, whatsapp: false })
      return
    }
    const grande = arquivos.find((a) => a.size > MAX_BYTES)
    if (grande) {
      setEstado({
        fase: 'erro',
        msg: `${arquivos.length > 1 ? `${grande.name} passa` : 'O arquivo passa'} de 4 MB. Exporte em Excel ou CSV (fica bem menor), ou um mês por arquivo.`,
        whatsapp: false,
      })
      return
    }
    const nomes = arquivos.map((a) => a.name)
    // 1) Cada arquivo num pedido: volta a forma compacta dele.
    const partes: unknown[] = []
    const avisos: string[] = []
    let primeiroErro: { msg: string; whatsapp: boolean } | null = null
    try {
      for (let i = 0; i < arquivos.length; i++) {
        const a = arquivos[i]
        setEstado({ fase: 'lendo', nomes, atual: i + 1 })
        const r = await fetch('/api/raio-x/arquivo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(a.name.slice(0, 120)) },
          body: a,
        })
        const j = await r.json().catch(() => ({}))
        if (r.ok && j.parte) {
          partes.push(j.parte)
          continue
        }
        const msg = j.error || (r.status === 413 ? 'O arquivo passa de 4 MB. Exporte em Excel ou CSV, ou um mês por arquivo.' : 'Não deu para ler este arquivo. Tente de novo.')
        primeiroErro ??= { msg, whatsapp: !!j.whatsapp }
        if (arquivos.length > 1) avisos.push(`${a.name} não leu: ${msg}`)
        if (r.status === 429) break
      }
      if (partes.length === 0) {
        setEstado({ fase: 'erro', msg: primeiroErro?.msg ?? 'Não deu para ler os arquivos. Tente de novo.', whatsapp: primeiroErro?.whatsapp ?? false })
        return
      }
      // 2) Junta as partes num raio-x só.
      setEstado({ fase: 'lendo', nomes, atual: 0 })
      const r = await fetch('/api/raio-x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partes }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.raio) {
        setEstado({ fase: 'erro', msg: j.error || (r.status === 413 ? 'São atendimentos demais para juntar de uma vez. Suba 2 meses por vez.' : 'Não deu para juntar os relatórios. Tente de novo.'), whatsapp: !!j.whatsapp })
        return
      }
      setEstado({ fase: 'pronto', raio: j.raio as RaioX, avisos: [...avisos, ...(Array.isArray(j.avisos) ? (j.avisos as string[]) : [])] })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setEstado({ fase: 'erro', msg: 'A internet caiu no meio do envio. Tente de novo.', whatsapp: false })
    }
  }

  const escolher = () => entrada.current?.click()
  const input = (
    <input
      ref={entrada}
      type="file"
      accept=".pdf,.xlsx,.xls,.csv,.html,.htm,.txt"
      multiple
      className="hidden"
      onChange={(e) => enviar(e.target.files)}
    />
  )

  if (estado.fase === 'pronto') {
    return (
      <>
        {input}
        <Resultado raio={estado.raio} avisos={estado.avisos} whatsapp={whatsapp} deNovo={() => { setEstado({ fase: 'inicio' }); setTimeout(escolher, 0) }} />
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
            <p className="b2-titulo text-[20px] font-extrabold">
              {estado.atual === 0
                ? 'Juntando os relatórios…'
                : estado.nomes.length > 1
                  ? `Lendo ${estado.atual} de ${estado.nomes.length}…`
                  : 'Lendo o relatório…'}
            </p>
            <p className="break-words text-[14px] text-suave">
              {estado.atual === 0 ? `${estado.nomes.length} arquivos` : estado.nomes[estado.atual - 1]}
            </p>
            <div className="mx-auto h-1.5 w-40 overflow-hidden rounded-full bg-[rgb(var(--b2-fio)/0.08)]">
              <div className="h-full w-1/2 animate-pulse rounded-full b2-enche" />
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <p className="b2-titulo text-[20px] font-extrabold">Suba os relatórios dos últimos meses</p>
              <p className="text-[14px] leading-relaxed text-suave">
                O de faturamento, de atendimentos ou de comissões com o valor de cada serviço. PDF, Excel ou CSV.
              </p>
            </div>
            <p className="mx-auto max-w-[440px] rounded-xl bg-[rgb(var(--b2-fio)/0.06)] px-3 py-2 text-[13px] leading-relaxed">
              <strong>Dica:</strong> escolha até {MAX_ARQUIVOS} arquivos de uma vez, um de cada mês. Com 3 meses, o raio-x tira a média e mostra de quantos em quantos dias o cliente volta.
            </p>
            <button type="button" onClick={escolher} className="b2-botao w-full sm:w-auto">
              <Icone nome="arquivo" tamanho={18} /> Escolher os arquivos
            </button>
            <p className="text-[12px] text-suave">Até 4 MB cada arquivo.</p>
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
          <li>Para a média, exporte um relatório de cada mês e escolha todos juntos (até 4 MB cada).</li>
        </ul>
      </details>
    </section>
  )
}

function Resultado({ raio, avisos, whatsapp, deNovo }: { raio: RaioX; avisos: string[]; whatsapp: string; deNovo: () => void }) {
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
  if (t.intervalo) kpis.push({ rotulo: 'Cliente volta a cada', valor: `${t.intervalo} dias` })
  // Mais de um mês: a média de um mês de 26 dias de trabalho.
  const fatorMedia = raio.dias > 35 ? 26 / raio.dias : null
  if (fatorMedia) kpis.unshift({ rotulo: 'Média por mês', valor: reais(Math.round((t.faturamento * fatorMedia) / 10) * 10) })
  const rel = raio.relatorios ?? []
  const maiorRel = Math.max(1, ...rel.map((r) => (r.dias > 0 ? r.faturamento / r.dias : 0)))

  return (
    <section className="space-y-4" aria-live="polite">
      <div className="b2-cartao b2-brilho overflow-hidden p-5 text-center">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-suave">Dinheiro na mesa no período</p>
        <p className="b2-num b2-metal mt-1 text-[48px] font-extrabold leading-none sm:text-[56px]">{reais(raio.mesa.total)}</p>
        <p className="mt-2 text-[14px] text-suave">
          {raio.periodo ? `${raio.periodo} · ` : ''}
          {rel.length > 1 ? `${rel.length} relatórios · ${raio.dias} dias de trabalho` : `${raio.dias} ${raio.dias === 1 ? 'dia' : 'dias'} com movimento`}
          {' · '}{raio.barbeiros.length} {raio.barbeiros.length === 1 ? 'barbeiro' : 'barbeiros'}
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

      {avisos.length > 0 && (
        <ul className="b2-cartao space-y-1.5 p-4 text-[13px] leading-relaxed text-suave">
          {avisos.map((a) => (
            <li key={a} className="flex gap-2">
              <Icone nome="alerta" tamanho={15} className="mt-0.5 shrink-0" />
              <span>{a}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {kpis.map((k) => (
          <div key={k.rotulo} className="b2-cartao p-4">
            <p className="text-[12px] font-bold uppercase tracking-wide text-suave">{k.rotulo}</p>
            <p className="b2-num mt-1 text-[20px] font-extrabold leading-tight">{k.valor}</p>
          </div>
        ))}
      </div>

      {rel.length > 1 && (
        <div className="b2-cartao space-y-3 p-5">
          <div>
            <h2 className="b2-titulo text-[18px] font-extrabold">Mês a mês</h2>
            <p className="text-[13px] text-suave">Faturamento de cada relatório. A barra compara a média por dia, para o mês curto não parecer queda.</p>
          </div>
          <ul className="space-y-3">
            {rel.map((r, i) => {
              const porDia = r.dias > 0 ? r.faturamento / r.dias : 0
              return (
                <li key={`${r.periodo}-${i}`} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate font-bold">{r.periodo || `Relatório ${i + 1}`}</span>
                    <span className="b2-num shrink-0 font-extrabold">{reais(r.faturamento)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[rgb(var(--b2-fio)/0.08)]" aria-hidden>
                    <div className="h-full rounded-full b2-enche-x" style={{ width: `${Math.max(2, (porDia / maiorRel) * 100)}%` }} />
                  </div>
                  <p className="text-[12px] text-suave">
                    {r.atendimentos.toLocaleString('pt-BR')} atendimentos · ticket {r.ticket != null ? reais(r.ticket) : '—'}
                    {porDia > 0 ? ` · ${reais(Math.round(porDia))} por dia` : ''}
                  </p>
                </li>
              )
            })}
          </ul>
        </div>
      )}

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
                {fatorMedia ? `${reais(Math.round((b.faturamento * fatorMedia) / 10) * 10)} por mês · ` : ''}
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

      <div className="b2-cartao b2-brilho space-y-4 overflow-hidden p-5">
        <div className="space-y-1 text-center">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-ouro-texto">BarberMeta 2.0</p>
          <h2 className="b2-titulo text-[22px] font-extrabold leading-tight">O que muda na sua barbearia</h2>
          <p className="mx-auto max-w-[480px] text-[14px] leading-relaxed text-suave">
            Cada ferramenta resolve um problema que hoje toma o seu tempo ou deixa dinheiro na mesa.
          </p>
          {raio.potencialMes > 0 && (
            <>
              <p className="pt-3 text-[14px] text-suave">Com os números do seu relatório, dá para ganhar até</p>
              <p className="b2-num b2-metal text-[40px] font-extrabold leading-none">
                {reais(raio.potencialMes)}<span className="text-[18px]"> por mês</span>
              </p>
              <p className="mx-auto max-w-[460px] pt-1 text-[12px] leading-relaxed text-suave">
                Estimativa feita com os números do seu relatório. O resultado depende da equipe e de você.
              </p>
            </>
          )}
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {raio.conquistas.map((c) => (
            <li key={c.chave} className="flex flex-col gap-2.5 rounded-2xl border border-[rgb(var(--b2-texto)/0.08)] bg-[rgb(var(--b2-texto)/0.03)] p-4">
              <div className="flex items-start justify-between gap-3">
                <Selo icone={c.icone} tamanho={30} />
                {c.ganhoMes != null && (
                  <span className="b2-num shrink-0 rounded-full b2-metal-fundo px-2.5 py-0.5 text-[13px] font-extrabold text-[rgb(var(--b2-sobre-ouro))]">
                    +{reais(c.ganhoMes)}/mês
                  </span>
                )}
              </div>
              <p className="b2-titulo text-[17px] font-extrabold leading-snug">{c.titulo}</p>
              <p className="text-[13px] leading-relaxed text-suave">
                <span className="font-bold text-[rgb(var(--b2-alerta-texto))]">Hoje: </span>
                {c.dor}
              </p>
              <p className="pt-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-ouro-texto">Com o BarberMeta 2.0</p>
              <ul className="space-y-1.5">
                {c.faz.map((x) => (
                  <li key={x} className="flex gap-2 text-[13px] leading-relaxed">
                    <Icone nome="ok" tamanho={15} className="mt-0.5 shrink-0 text-ouro-texto" />
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-auto flex gap-1.5 rounded-xl bg-[rgb(var(--b2-texto)/0.05)] px-3 py-2 text-[13px] font-semibold leading-relaxed text-ouro-texto">
                <Icone nome="subiu" tamanho={15} className="mt-0.5 shrink-0" />
                <span>{semQuebra(c.resultado)}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>

      <div className="b2-cartao space-y-4 p-5">
        <div className="space-y-1 text-center">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.16em] text-ouro-texto">BarberMeta 2.0 · assinatura mensal</p>
          <h2 className="b2-titulo text-[20px] font-extrabold">Tudo o que o BarberMeta faz por você</h2>
          <p className="mx-auto max-w-[480px] text-[13px] leading-relaxed text-suave">Numa assinatura só, no celular do dono e de cada barbeiro.</p>
        </div>
        <div className="space-y-5">
          {TUDO.map((g) => (
            <div key={g.grupo} className="space-y-2.5">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ouro-texto">{g.grupo}</p>
              <ul className="grid gap-3 sm:grid-cols-2">
                {g.itens.map((x) => (
                  <li key={x.titulo} className="flex items-start gap-3">
                    <Selo icone={x.icone} />
                    <span>
                      <span className="block text-[15px] font-bold leading-snug">{x.titulo}</span>
                      <span className="block text-[13px] leading-snug text-suave">{x.texto}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex items-start gap-3 rounded-xl bg-[rgb(var(--b2-texto)/0.05)] p-3">
            <Selo icone="atualizar" />
            <span>
              <span className="block text-[15px] font-bold leading-snug">E tudo o que for lançado</span>
              <span className="block text-[13px] leading-snug text-suave">Cada ferramenta nova entra na sua assinatura, sem pagar nada a mais.</span>
            </span>
          </div>
        </div>
        <a
          href={linkZap(
            whatsapp,
            raio.potencialMes > 0
              ? `Oi! Fiz o raio-x grátis: deu ${reais(raio.mesa.total)} na mesa e potencial de ${reais(raio.potencialMes)} por mês. Quero o BarberMeta 2.0.`
              : `Oi! Fiz o raio-x grátis da minha barbearia. Quero o BarberMeta 2.0.`,
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="b2-botao w-full"
        >
          <Icone nome="foguete" tamanho={18} /> Quero o BarberMeta 2.0
        </a>
        <p className="text-center text-[12px] text-suave">Você fala direto com a gente no WhatsApp, já com o resultado do seu raio-x.</p>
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
