'use client'

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import type { DadosTv, LinhaTv } from '@/lib/bm2/tv'

const COR: Record<NomeFaixa, string> = {
  bronze: 'rgb(var(--b2-bronze))',
  prata: 'rgb(var(--b2-prata))',
  ouro: 'rgb(var(--b2-ouro-faixa))',
}
const ATUALIZA_MS = 60_000

/** Tela da TV: ranking da equipe, meta da casa e relógio. Atualiza sozinha. */
export default function TelaTv({ dados }: { dados: DadosTv }) {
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

  const duasColunas = dados.equipe.length > 7
  const hora = agora?.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }) ?? ''

  return (
    <main className="flex h-dvh flex-col gap-[2vh] p-[2.5vh_3vw]" style={{ fontSize: 'clamp(14px, 1.6vh, 28px)' }}>
      <header className="flex items-center gap-[1.5vw]">
        {dados.barbearia.logoUrl ? (
          <img src={dados.barbearia.logoUrl} alt="" className="h-[6vh] w-[6vh] rounded-full object-cover ring-1 ring-b2-borda" />
        ) : (
          <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="" className="h-[6vh] w-[6vh]" />
        )}
        <div className="min-w-0 flex-1">
          <h1 className="b2-titulo truncate font-bold leading-tight" style={{ fontSize: '4vh' }}>{dados.barbearia.nome}</h1>
          <p className="text-b2-suave" style={{ fontSize: '2vh' }}>Metas de {dados.periodo} · faltam {dados.diasRestantes} {dados.diasRestantes === 1 ? 'dia' : 'dias'} de trabalho</p>
        </div>
        <p className="b2-num font-bold tabular-nums" style={{ fontSize: '5vh' }} suppressHydrationWarning>{hora}</p>
        <button type="button" onClick={telaCheia} className="grid h-[5vh] w-[5vh] place-items-center rounded-full bg-b2-sup2 text-b2-suave" aria-label="Tela cheia">
          <Icone nome="telaCheia" tamanho={22} />
        </button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[30%_1fr] gap-[2vw]">
        {/* Casa */}
        <section className="b2-cartao b2-brilho flex flex-col items-center justify-center gap-[2vh] p-[3vh]">
          <p className="font-semibold text-b2-suave" style={{ fontSize: '2.4vh' }}>Meta da casa</p>
          <AnelTv pct={dados.casa.pct} faixa={dados.casa.faixa} />
          <p className="text-center font-semibold" style={{ fontSize: '2.6vh' }}>
            {dados.casa.faixa ? `Já no ${NOMES_FAIXA[dados.casa.faixa]}` : 'Rumo ao Bronze'}
            {dados.casa.proxima && dados.casa.faixa ? ` · rumo ao ${dados.casa.proxima}` : ''}
          </p>
          {dados.mostrarValores && dados.casa.valor != null && (
            <div className="text-center">
              <p className="b2-num font-bold" style={{ fontSize: '4vh' }}>{reais(dados.casa.valor)}</p>
              {dados.casa.falta != null && dados.casa.falta > 0 && (
                <p className="text-b2-suave" style={{ fontSize: '2vh' }}>faltam {reais(dados.casa.falta)}{dados.casa.porDia ? ` · ${reais(dados.casa.porDia)} por dia` : ''}</p>
              )}
            </div>
          )}
          {dados.pontos && dados.pontos.length > 0 && (
            <div className="w-full border-t border-b2-borda pt-[1.5vh]">
              <p className="mb-[0.8vh] font-semibold text-b2-suave" style={{ fontSize: '1.9vh' }}>Campanha de pontos</p>
              <ol className="space-y-[0.5vh]" style={{ fontSize: '2vh' }}>
                {dados.pontos.slice(0, 3).map((p, i) => (
                  <li key={p.nome} className="flex justify-between"><span>{i + 1}º {primeiroNome(p.nome)}</span><span className="b2-num font-semibold">{p.pontos} pts</span></li>
                ))}
              </ol>
            </div>
          )}
        </section>

        {/* Ranking */}
        <section className={`grid min-h-0 content-start gap-[1.2vh] ${duasColunas ? 'grid-cols-2 gap-x-[1.5vw]' : 'grid-cols-1'}`} aria-label="Ranking da equipe">
          {dados.equipe.map((l, i) => <LinhaRanking key={l.id} l={l} pos={i + 1} compacta={duasColunas} />)}
          {dados.equipe.length === 0 && <p className="text-b2-suave">Sem barbeiros ativos.</p>}
        </section>
      </div>

      <footer className="flex items-center justify-between text-b2-fraco" style={{ fontSize: '1.6vh' }}>
        <span>Atualiza sozinho a cada minuto</span>
        <span>BarberMeta</span>
      </footer>

      {festa && <FestaTv textos={festa} />}
    </main>
  )
}

function LinhaRanking({ l, pos, compacta }: { l: LinhaTv; pos: number; compacta: boolean }) {
  const alt = compacta ? 6.5 : 8
  const largura = Math.min(100, Math.max(0, l.pct))
  return (
    <div className="b2-cartao flex items-center gap-[1vw] px-[1.2vw]" style={{ minHeight: `${alt}vh` }}>
      <span className={`b2-num w-[2.2em] shrink-0 text-center font-bold ${pos <= 3 ? 'text-b2-ouro-texto' : 'text-b2-fraco'}`} style={{ fontSize: '3vh' }}>{pos}º</span>
      <Avatar nome={l.nome} foto={l.foto} tamanho={48} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate font-semibold" style={{ fontSize: '2.6vh' }}>
            {primeiroNome(l.nome)}
            {l.subiuHoje && <span className="ml-2 text-b2-bom-texto" style={{ fontSize: '1.8vh' }}>▲ hoje</span>}
            {l.sequencia >= 3 && <span className="ml-2 text-b2-alerta-texto" style={{ fontSize: '1.8vh' }}>🔥 {l.sequencia}</span>}
          </p>
          <p className="b2-num shrink-0 font-bold" style={{ fontSize: '2.8vh' }}>{l.pct}%</p>
        </div>
        <div className="mt-[0.6vh] h-[1.1vh] overflow-hidden rounded-full bg-b2-sup3">
          <div className="h-full rounded-full" style={{ width: `${largura}%`, background: l.faixa ? COR[l.faixa] : 'rgb(var(--b2-ouro-dado))' }} />
        </div>
        <p className="mt-[0.4vh] truncate text-b2-suave" style={{ fontSize: '1.8vh' }}>
          {l.faixa ? NOMES_FAIXA[l.faixa] : 'Sem faixa ainda'}
          {l.proxima ? ` · rumo ao ${l.proxima}` : l.faixa ? ' · bateu tudo!' : ''}
          {l.valor != null ? ` · ${reais(l.valor)}` : ''}
          {l.falta != null && l.falta > 0 ? ` · faltam ${reais(l.falta)}` : ''}
        </p>
      </div>
    </div>
  )
}

function AnelTv({ pct, faixa }: { pct: number; faixa: NomeFaixa | null }) {
  const t = 220
  const traco = 18
  const r = (t - traco) / 2
  const c = 2 * Math.PI * r
  const frac = Math.min(1, Math.max(0, pct / 100))
  return (
    <div className="relative" style={{ width: '24vh', height: '24vh' }}>
      <svg viewBox={`0 0 ${t} ${t}`} className="h-full w-full -rotate-90" aria-hidden>
        <circle cx={t / 2} cy={t / 2} r={r} fill="none" stroke="rgb(var(--b2-sup3))" strokeWidth={traco} />
        <circle cx={t / 2} cy={t / 2} r={r} fill="none" stroke={faixa ? COR[faixa] : 'rgb(var(--b2-ouro-dado))'} strokeWidth={traco}
          strokeLinecap="round" strokeDasharray={`${c * frac} ${c}`} />
      </svg>
      <span className="b2-num absolute inset-0 grid place-items-center font-bold" style={{ fontSize: '6vh' }}>{pct}%</span>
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
