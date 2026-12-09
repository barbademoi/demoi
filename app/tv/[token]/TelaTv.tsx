'use client'

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/components/bm2/Avatar'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import type { DadosTv, LinhaTv, MarcaTv } from '@/lib/bm2/tv'
import { CHAVE_TOKEN_TV } from '@/lib/bm2/tvCliente'

const COR: Record<NomeFaixa, string> = {
  bronze: 'rgb(var(--b2-bronze))',
  prata: 'rgb(var(--b2-prata))',
  ouro: 'rgb(var(--b2-ouro-faixa))',
}
const ATUALIZA_MS = 60_000

/** Tela da TV: ranking da equipe, meta da casa e relógio. Atualiza sozinha. */
export default function TelaTv({ dados, token }: { dados: DadosTv; token: string }) {
  const router = useRouter()
  const [agora, setAgora] = useState<Date | null>(null)
  const [festa, setFesta] = useState<string[] | null>(null)
  const anterior = useRef<DadosTv | null>(null)

  // Relógio e atualização.
  useEffect(() => {
    setAgora(new Date())
    const relogio = setInterval(() => setAgora(new Date()), 15_000)
    const busca = setInterval(() => router.refresh(), ATUALIZA_MS)
    return () => { clearInterval(relogio); clearInterval(busca) }
  }, [router])

  // A TV lembra o link: da próxima vez, barbermeta.com.br/tv abre direto aqui.
  useEffect(() => {
    try { localStorage.setItem(CHAVE_TOKEN_TV, token) } catch { /* segue */ }
  }, [token])

  // Tela sempre acesa (quando o navegador deixa).
  useEffect(() => {
    let trava: { release: () => Promise<void> } | null = null
    const pedir = async () => {
      try {
        const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
        trava = (await nav.wakeLock?.request('screen')) ?? null
      } catch { /* sem permissão: segue */ }
    }
    void pedir()
    const voltou = () => { if (document.visibilityState === 'visible') void pedir() }
    document.addEventListener('visibilitychange', voltou)
    return () => { document.removeEventListener('visibilitychange', voltou); void trava?.release() }
  }, [])

  // Comemora quando alguém subiu de faixa (ou a casa) desde a última leitura.
  useEffect(() => {
    const antes = anterior.current
    anterior.current = dados
    if (!antes || antes.versao === dados.versao) return
    const ordem: (NomeFaixa | null)[] = [null, 'bronze', 'prata', 'ouro']
    const subiu = (a: NomeFaixa | null, d: NomeFaixa | null) => ordem.indexOf(d) > ordem.indexOf(a)
    const textos: string[] = []
    const mapaAntes = new Map(antes.equipe.map((l) => [l.id, l]))
    for (const l of dados.equipe) {
      const a = mapaAntes.get(l.id)
      if (a && l.faixa && subiu(a.faixa, l.faixa)) textos.push(`${primeiroNome(l.nome)} chegou no ${NOMES_FAIXA[l.faixa]}!`)
    }
    if (dados.casa.faixa && subiu(antes.casa.faixa, dados.casa.faixa)) textos.push(`A barbearia chegou no ${NOMES_FAIXA[dados.casa.faixa]}!`)
    if (textos.length > 0) {
      setFesta(textos)
      const t = setTimeout(() => setFesta(null), 12_000)
      return () => clearTimeout(t)
    }
  }, [dados])

  function telaCheia() {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (el.requestFullscreen) void el.requestFullscreen()
    else el.webkitRequestFullscreen?.()
  }

  const n = dados.equipe.length
  const duasColunas = n > 7
  const mostrarDestaques = n <= 6
  const hora = agora?.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) ?? ''
  const dataCrua = agora?.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' }) ?? ''
  const data = dataCrua.charAt(0).toUpperCase() + dataCrua.slice(1)
  const frases = frasesDoLetreiro(dados)
  const r = dados.resumo

  return (
    <main className="flex h-dvh flex-col gap-[1.8vh] p-[2.2vh_2.6vw]" style={{ fontSize: 'clamp(14px, 1.6vh, 28px)' }}>
      <header className="flex items-center gap-[1.5vw]">
        {dados.barbearia.logoUrl ? (
          <img src={dados.barbearia.logoUrl} alt="" className="h-[6.5vh] w-[6.5vh] rounded-full object-cover ring-1 ring-b2-borda" />
        ) : (
          <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="" className="h-[6.5vh] w-[6.5vh]" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="b2-titulo truncate font-bold leading-tight" style={{ fontSize: '4vh' }}>{dados.barbearia.nome}</h1>
          <p className="text-b2-suave" style={{ fontSize: '2vh' }}>
            Metas de {dados.periodo} · dia {Math.min(dados.dias.feitos + 1, dados.dias.total)} de {dados.dias.total} · faltam {dados.diasRestantes} {dados.diasRestantes === 1 ? 'dia' : 'dias'} de trabalho
          </p>
        </div>
        <div className="text-right">
          <p className="b2-num font-bold leading-none tabular-nums" style={{ fontSize: '5.4vh' }} suppressHydrationWarning>{hora}</p>
          <p className="text-b2-suave" style={{ fontSize: '1.7vh' }} suppressHydrationWarning>{data}</p>
        </div>
        <button type="button" onClick={telaCheia} className="grid h-[5vh] w-[5vh] place-items-center rounded-full bg-b2-sup2 text-b2-suave" aria-label="Tela cheia">
          <Icone nome="telaCheia" tamanho={22} />
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[31%_1fr] gap-[1.6vw]">
        {/* Coluna da casa */}
        <div className="flex min-h-0 flex-col gap-[1.6vh]">
          <section className="b2-cartao b2-brilho flex min-h-0 flex-1 flex-col items-center gap-[1.4vh] overflow-hidden p-[2.4vh_1.6vw]">
            <p className="font-semibold text-b2-suave" style={{ fontSize: '2.2vh' }}>Meta da casa</p>
            <AnelTv pct={dados.casa.pct} faixa={dados.casa.faixa} />
            <p className="text-center font-semibold" style={{ fontSize: '2.4vh' }}>
              {dados.casa.faixa ? `Já no ${NOMES_FAIXA[dados.casa.faixa]}` : dados.casa.marcas.length ? 'Rumo ao Bronze' : 'Sem meta da casa'}
              {dados.casa.proxima && dados.casa.faixa ? ` · ${dados.casa.pctProxima}% do ${dados.casa.proxima}` : ''}
            </p>
            {dados.casa.marcas.length > 0 && <BarraTv pct={dados.casa.pct} faixa={dados.casa.faixa} marcas={dados.casa.marcas} rotulos />}
            {dados.mostrarValores && dados.casa.valor != null && (
              <div className="text-center">
                <p className="b2-num font-bold leading-tight" style={{ fontSize: '3.6vh' }}>{reais(dados.casa.valor)}</p>
                {dados.casa.falta != null && dados.casa.falta > 0 && (
                  <p className="text-b2-suave" style={{ fontSize: '1.9vh' }}>faltam {reais(dados.casa.falta)}{dados.casa.porDia ? ` · ${reais(dados.casa.porDia)} por dia` : ''}</p>
                )}
              </div>
            )}
            {dados.casa.curva.length > 1 && (
              <div className="mt-auto w-full min-h-0">
                <MiniGraficoTv curva={dados.casa.curva} reta={dados.casa.reta} total={dados.dias.total} />
              </div>
            )}
          </section>

          <section className="grid grid-cols-3 gap-[0.8vw]" aria-label="Resumo da equipe">
            <NumeroTv valor={r.comMeta ? `${r.noRitmo}/${r.comMeta}` : '—'} rotulo="no ritmo" icone="relogio" />
            <NumeroTv valor={`${r.comFaixa}/${r.total}`} rotulo="com faixa" icone="trofeu" />
            <NumeroTv valor={String(r.lancaramHoje)} rotulo="subiram hoje" icone="subiu" />
          </section>

          {dados.pontos && dados.pontos.length > 0 && (
            <section className="b2-cartao p-[1.6vh_1.2vw]">
              <p className="mb-[0.8vh] flex items-center gap-2 font-semibold text-b2-suave" style={{ fontSize: '1.9vh' }}><Icone nome="estrela" tamanho={18} />Campanha de pontos</p>
              <ol className="space-y-[0.5vh]" style={{ fontSize: '2vh' }}>
                {dados.pontos.slice(0, 3).map((p, i) => (
                  <li key={p.nome} className="flex justify-between"><span>{i + 1}º {primeiroNome(p.nome)}</span><span className="b2-num font-semibold">{p.pontos} pts</span></li>
                ))}
              </ol>
            </section>
          )}
        </div>

        {/* Coluna do ranking */}
        <div className="flex min-h-0 flex-col gap-[1.6vh]">
          <section
            className={`grid min-h-0 flex-1 gap-[1.1vh] ${duasColunas ? 'grid-cols-2 gap-x-[1.2vw]' : 'grid-cols-1'}`}
            style={{ gridAutoRows: duasColunas ? 'minmax(0, 1fr)' : 'minmax(0, 13vh)', alignContent: 'start' }}
            aria-label="Ranking da equipe"
          >
            {dados.equipe.map((l, i) => <LinhaRanking key={l.id} l={l} pos={i + 1} compacta={duasColunas} />)}
            {n === 0 && <p className="text-b2-suave">Sem barbeiros ativos.</p>}
          </section>

          {mostrarDestaques && n > 0 && (
            <section className="grid grid-cols-3 gap-[1vw]" aria-label="Destaques">
              <DestaqueTv
                icone="fogo"
                titulo="Maior sequência"
                texto={dados.destaques.maiorSequencia ? primeiroNome(dados.destaques.maiorSequencia.nome) : 'Ninguém ainda'}
                detalhe={dados.destaques.maiorSequencia ? `${dados.destaques.maiorSequencia.dias} dias no ritmo` : 'Quem ficar 2 dias no ritmo aparece aqui'}
              />
              <DestaqueTv
                icone="metas"
                titulo="Mais perto de subir"
                texto={dados.destaques.maisPerto ? primeiroNome(dados.destaques.maisPerto.nome) : '—'}
                detalhe={dados.destaques.maisPerto ? `${dados.destaques.maisPerto.pct}% do ${dados.destaques.maisPerto.faixa}` : 'Ninguém passou da metade da próxima faixa'}
              />
              <DestaqueTv
                icone="subiu"
                titulo="Subiram hoje"
                texto={dados.destaques.subiramHoje.length ? dados.destaques.subiramHoje.slice(0, 3).map(primeiroNome).join(', ') : 'Ainda não'}
                detalhe={dados.destaques.subiramHoje.length > 3 ? `e mais ${dados.destaques.subiramHoje.length - 3}` : dados.destaques.subiramHoje.length ? 'lançamento de hoje' : 'Aparece quando o dono lançar'}
              />
            </section>
          )}
        </div>
      </div>

      <footer className="flex items-center gap-[1.5vw] rounded-full bg-b2-sup2 px-[1.5vw] py-[1vh]" style={{ fontSize: '2vh' }}>
        <span className="shrink-0 font-bold text-b2-ouro-texto">AO VIVO</span>
        <Letreiro frases={frases} />
        <span className="shrink-0 text-b2-fraco" style={{ fontSize: '1.6vh' }}>BarberMeta</span>
      </footer>

      {festa && <FestaTv textos={festa} />}
    </main>
  )
}

/** Frases que passam no rodapé, montadas só com o que a TV pode mostrar. */
function frasesDoLetreiro(d: DadosTv): string[] {
  const f: string[] = []
  const r = d.resumo
  if (d.destaques.maiorSequencia && d.destaques.maiorSequencia.dias >= 3) f.push(`🔥 ${primeiroNome(d.destaques.maiorSequencia.nome)} está há ${d.destaques.maiorSequencia.dias} dias no ritmo da meta`)
  if (d.destaques.maisPerto) f.push(`${primeiroNome(d.destaques.maisPerto.nome)} já fez ${d.destaques.maisPerto.pct}% do ${d.destaques.maisPerto.faixa}. Falta pouco!`)
  if (r.noOuro > 0) f.push(`🏆 ${r.noOuro} ${r.noOuro === 1 ? 'barbeiro já bateu' : 'barbeiros já bateram'} o Ouro neste mês`)
  if (r.comMeta > 0) f.push(`${r.noRitmo} de ${r.comMeta} no ritmo da meta até hoje`)
  if (d.destaques.subiramHoje.length) f.push(`Subiram hoje: ${d.destaques.subiramHoje.map(primeiroNome).join(', ')}`)
  if (d.casa.proxima) f.push(`A casa está em ${d.casa.pct}% da meta. Rumo ao ${d.casa.proxima}!`)
  else if (d.casa.faixa) f.push(`A casa já bateu o ${NOMES_FAIXA[d.casa.faixa]}! 🎉`)
  f.push(`Faltam ${d.diasRestantes} ${d.diasRestantes === 1 ? 'dia' : 'dias'} de trabalho em ${d.periodo}`)
  return f
}

function Letreiro({ frases }: { frases: string[] }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (frases.length < 2) return
    const t = setInterval(() => setI((x) => (x + 1) % frases.length), 8000)
    return () => clearInterval(t)
  }, [frases.length])
  const frase = frases[i % Math.max(1, frases.length)] ?? ''
  return <p key={frase} className="b2-letreiro min-w-0 flex-1 truncate" aria-live="off">{frase}</p>
}

function NumeroTv({ valor, rotulo, icone }: { valor: string; rotulo: string; icone: NomeIcone }) {
  return (
    <div className="b2-cartao flex flex-col items-center justify-center p-[1.4vh_0.6vw] text-center">
      <Icone nome={icone} tamanho={22} className="mb-[0.4vh] text-b2-ouro-texto" />
      <p className="b2-num font-bold leading-none" style={{ fontSize: '3.6vh' }}>{valor}</p>
      <p className="mt-[0.4vh] text-b2-suave" style={{ fontSize: '1.7vh' }}>{rotulo}</p>
    </div>
  )
}

function DestaqueTv({ icone, titulo, texto, detalhe }: { icone: NomeIcone; titulo: string; texto: string; detalhe: string }) {
  return (
    <div className="b2-cartao flex items-center gap-[1vw] p-[1.6vh_1.2vw]">
      <span className="grid h-[6vh] w-[6vh] shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome={icone} tamanho={28} /></span>
      <div className="min-w-0">
        <p className="text-b2-suave" style={{ fontSize: '1.7vh' }}>{titulo}</p>
        <p className="truncate font-bold" style={{ fontSize: '2.6vh' }}>{texto}</p>
        <p className="truncate text-b2-fraco" style={{ fontSize: '1.6vh' }}>{detalhe}</p>
      </div>
    </div>
  )
}

function BarraTv({ pct, faixa, marcas, rotulos = false }: { pct: number; faixa: NomeFaixa | null; marcas: MarcaTv[]; rotulos?: boolean }) {
  const largura = Math.min(100, Math.max(0, pct))
  return (
    <div className="w-full">
      <div className="relative h-[1.2vh] rounded-full bg-b2-sup3">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${largura}%`, background: faixa ? COR[faixa] : 'rgb(var(--b2-ouro-dado))' }} />
        {marcas.map((m) => (
          <span key={m.nome} className="absolute top-1/2 h-[2.2vh] w-[0.35vh] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${Math.min(99.6, m.pct)}%`, background: COR[m.nome], boxShadow: '0 0 0 0.25vh rgb(var(--b2-sup))' }} aria-hidden />
        ))}
      </div>
      {rotulos && (
        <p className="mt-[1.2vh] flex flex-wrap items-center justify-center gap-x-[1.2vw] gap-y-[0.4vh] text-b2-suave" style={{ fontSize: '1.5vh' }}>
          {marcas.map((m) => (
            <span key={m.nome} className="flex items-center gap-[0.4vw]">
              <i className="inline-block h-[0.9vh] w-[0.9vh] rounded-full" style={{ background: COR[m.nome] }} aria-hidden />
              {NOMES_FAIXA[m.nome]}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}

/** O mês da casa em % da meta: linha dourada (feito) e tracejado (ritmo da próxima faixa). */
function MiniGraficoTv({ curva, reta, total }: { curva: number[]; reta: number[]; total: number }) {
  const w = 400
  const h = 120
  const pad = 6
  const dias = Math.max(total, curva.length, reta.length, 2)
  const max = Math.max(100, ...curva, ...reta) || 100
  const x = (i: number) => pad + (i / (dias - 1)) * (w - pad * 2)
  const y = (v: number) => h - pad - (v / max) * (h - pad * 2)
  const linha = (s: number[]) => s.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const area = curva.length > 1 ? `${linha(curva)} L${x(curva.length - 1).toFixed(1)},${h - pad} L${x(0).toFixed(1)},${h - pad} Z` : ''
  const ultimo = curva.length - 1
  return (
    <figure className="w-full">
      <figcaption className="mb-[0.6vh] flex items-center justify-between text-b2-suave" style={{ fontSize: '1.6vh' }}>
        <span>O mês até aqui</span>
        <span className="flex items-center gap-[0.8vw]">
          <span className="flex items-center gap-1"><i className="inline-block h-[0.4vh] w-[1.6vh] rounded-full" style={{ background: 'rgb(var(--b2-ouro-dado))' }} />feito</span>
          {reta.length > 0 && <span className="flex items-center gap-1"><i className="inline-block w-[1.6vh] border-t-2 border-dashed border-b2-fraco" />ritmo</span>}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-[11vh] w-full" preserveAspectRatio="none" role="img" aria-label={`A casa está em ${Math.round(curva[ultimo] ?? 0)}% da meta`}>
        <line x1={pad} x2={w - pad} y1={y(100)} y2={y(100)} stroke="rgb(var(--b2-borda))" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {area && <path d={area} fill="rgb(var(--b2-ouro-dado) / 0.14)" />}
        {reta.length > 1 && <path d={linha(reta)} fill="none" stroke="rgb(var(--b2-fraco))" strokeWidth={2} strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}
        {curva.length > 1 && <path d={linha(curva)} fill="none" stroke="rgb(var(--b2-ouro-dado))" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </svg>
    </figure>
  )
}

function LinhaRanking({ l, pos, compacta }: { l: LinhaTv; pos: number; compacta: boolean }) {
  return (
    <div className={`b2-cartao flex h-full items-center gap-[1vw] px-[1.2vw] ${pos === 1 && l.pct > 0 ? 'ring-1 ring-b2-ouro/50' : ''}`} style={{ minHeight: compacta ? '6vh' : '8vh' }}>
      <span className={`b2-num w-[2.2em] shrink-0 text-center font-bold ${pos <= 3 ? 'text-b2-ouro-texto' : 'text-b2-fraco'}`} style={{ fontSize: compacta ? '2.6vh' : '3.2vh' }}>{pos}º</span>
      <Avatar nome={l.nome} foto={l.foto} tamanho={compacta ? 44 : 60} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate font-semibold" style={{ fontSize: compacta ? '2.3vh' : '2.8vh' }}>
            {primeiroNome(l.nome)}
            {l.subiuHoje && <span className="ml-2 text-b2-bom-texto" style={{ fontSize: '1.8vh' }}>▲ hoje</span>}
            {l.sequencia >= 3 && <span className="ml-2 text-b2-alerta-texto" style={{ fontSize: '1.8vh' }}>🔥 {l.sequencia}</span>}
          </p>
          <p className="b2-num shrink-0 font-bold" style={{ fontSize: compacta ? '2.5vh' : '3vh' }}>{l.pct}%</p>
        </div>
        <div className="mt-[0.7vh]">
          {l.marcas.length > 0 ? <BarraTv pct={l.pct} faixa={l.faixa} marcas={l.marcas} /> : <div className="h-[1.2vh] rounded-full bg-b2-sup3" />}
        </div>
        <p className="mt-[0.6vh] flex items-center gap-[0.6vw] truncate text-b2-suave" style={{ fontSize: '1.8vh' }}>
          {l.faixa && <span className="rounded-full px-[0.6vw] font-semibold" style={{ background: `color-mix(in srgb, ${COR[l.faixa]} 22%, transparent)`, color: COR[l.faixa] }}>{NOMES_FAIXA[l.faixa]}</span>}
          <span className="truncate">
            {l.proxima ? `${l.pctProxima}% do ${l.proxima}` : l.faixa ? 'bateu todas as faixas!' : l.marcas.length ? '' : 'sem meta cadastrada'}
            {l.noRitmo === true ? ' · no ritmo' : l.noRitmo === false ? ' · abaixo do ritmo' : ''}
            {l.valor != null ? ` · ${reais(l.valor)}` : ''}
            {l.falta != null && l.falta > 0 ? ` · faltam ${reais(l.falta)}` : ''}
          </span>
        </p>
      </div>
    </div>
  )
}

function AnelTv({ pct, faixa }: { pct: number; faixa: NomeFaixa | null }) {
  const t = 220
  const traco = 20
  const r = (t - traco) / 2
  const c = 2 * Math.PI * r
  const frac = Math.min(1, Math.max(0, pct / 100))
  return (
    <div className="relative shrink-0" style={{ width: '21vh', height: '21vh' }}>
      <svg viewBox={`0 0 ${t} ${t}`} className="h-full w-full -rotate-90" aria-hidden>
        <circle cx={t / 2} cy={t / 2} r={r} fill="none" stroke="rgb(var(--b2-sup3))" strokeWidth={traco} />
        <circle cx={t / 2} cy={t / 2} r={r} fill="none" stroke={faixa ? COR[faixa] : 'rgb(var(--b2-ouro-dado))'} strokeWidth={traco}
          strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} />
      </svg>
      <span className="b2-num absolute inset-0 grid place-items-center font-bold" style={{ fontSize: '5.4vh' }}>{pct}%</span>
    </div>
  )
}

function FestaTv({ textos }: { textos: string[] }) {
  const pedacos = useMemo(() => Array.from({ length: 60 }, (_, i) => ({
    x: `${(i * 37) % 100}%`, c: ['rgb(var(--b2-ouro))', 'rgb(var(--b2-bom))', 'rgb(var(--b2-bronze))', 'rgb(var(--b2-prata))'][i % 4],
    d: `${2.5 + ((i * 13) % 10) / 8}s`, a: `${((i * 7) % 20) / 10}s`,
  })), [])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60" role="status">
      <div className="b2-confete" aria-hidden>
        {pedacos.map((p, i) => <i key={i} style={{ '--x': p.x, '--c': p.c, '--d': p.d, '--a': p.a } as CSSProperties} />)}
      </div>
      <div className="b2-festa b2-cartao px-[5vw] py-[5vh] text-center">
        <span className="mx-auto mb-[2vh] grid h-[10vh] w-[10vh] place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="trofeu" tamanho={56} /></span>
        {textos.map((t) => <p key={t} className="b2-titulo font-bold" style={{ fontSize: '5vh' }}>{t}</p>)}
      </div>
    </div>
  )
}
