import Link from 'next/link'
import { reais, primeiroNome, dataCurta, quandoFoi } from '@/lib/bm2/formato'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { AnoPassado, DiagnosticoSalvo, TemporadaComRanking } from '@/lib/bm2/fase3'
import Icone from './Icone'
import BotaoDiagnostico from './BotaoDiagnostico'

/** Cartões da fase 3 na tela Hoje do dono. */

export function CartaoDiagnostico({ d }: { d: DiagnosticoSalvo | null }) {
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-diag">
      <div className="flex items-center justify-between gap-2">
        <h2 id="t-diag" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="brilho" tamanho={18} className="text-b2-ouro-texto" />Diagnóstico da semana</h2>
        {d && <span className="text-[11px] text-b2-fraco">{d.fonte === 'ia' ? 'IA' : 'Regras'} · {quandoFoi(d.criadoEm) ?? dataCurta(d.semana)}</span>}
      </div>
      {d ? (
        <>
          <ul className="mt-2 space-y-1.5">
            {d.fatos.map((f, i) => (
              <li key={i} className="flex gap-2 text-[14px] leading-snug"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-b2-ouro" aria-hidden />{f}</li>
            ))}
          </ul>
          <p className="mt-3 rounded-xl bg-b2-ouro/10 px-3 py-2.5 text-[14px] leading-snug"><strong className="text-b2-ouro-texto">Ação da semana:</strong> {d.acao}</p>
        </>
      ) : (
        <p className="mt-1 text-[13px] text-b2-suave">Toda segunda de manhã chega um resumo com 3 fatos e 1 ação para a semana. Quer ver o desta semana agora?</p>
      )}
      <BotaoDiagnostico temAgora={!!d} />
    </section>
  )
}

export function CartaoAnoPassado({ a, rotulo }: { a: AnoPassado | null; rotulo: string }) {
  if (!a?.casa) return null
  const c = a.casa
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-ano-casa">
      <h2 id="t-ano-casa" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="calendario" tamanho={18} className="text-b2-ouro-texto" />{capitalizar(nomeMes(a.mes))} de {a.ano}</h2>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
          <p className="text-[11px] text-b2-suave">Mês inteiro</p>
          <p className="b2-num text-[16px] font-bold">{reais(c.cheio)}</p>
        </div>
        <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
          <p className="text-[11px] text-b2-suave">Mesmo ponto</p>
          <p className="b2-num text-[16px] font-bold">{reais(c.mesmoPonto)}</p>
        </div>
        <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
          <p className="text-[11px] text-b2-suave">Agora</p>
          <p className={`b2-num text-[16px] font-bold ${c.pct == null ? '' : c.pct >= 0 ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{c.pct == null ? '—' : `${c.pct >= 0 ? '+' : ''}${c.pct}%`}</p>
        </div>
      </div>
      <p className="mt-2 text-[12px] text-b2-fraco">“Mesmo ponto” é o ano passado na mesma fração do mês ({rotulo} da casa).</p>
    </section>
  )
}

export function CartaoTemporadaDono({ r }: { r: TemporadaComRanking | null }) {
  if (!r) {
    return (
      <Link href="/v2/temporadas" className="b2-cartao flex items-center gap-3 p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="trofeu" tamanho={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Criar uma temporada</span>
          <span className="block text-[13px] text-b2-suave">Desafio de 2 a 4 semanas com prêmio para a equipe</span>
        </span>
        <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
      </Link>
    )
  }
  const { temporada: t, estado, ranking } = r
  return (
    <Link href="/v2/temporadas" className="b2-cartao block p-4" aria-label={`Temporada ${t.nome}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Temporada</p>
          <p className="truncate text-[16px] font-bold">{t.nome}</p>
        </div>
        <span className="shrink-0 rounded-full bg-b2-sup3 px-3 py-1 text-[12px] font-semibold">
          {estado.fase === 'antes' ? `Começa ${dataCurta(t.inicio)}` : estado.diasRestantes === 0 ? 'Último dia' : `Faltam ${estado.diasRestantes} dias`}
        </span>
      </div>
      {estado.fase !== 'antes' && ranking.length > 0 && (
        <ol className="mt-2 space-y-1">
          {ranking.slice(0, 3).map((l) => (
            <li key={l.id} className="flex items-center gap-2 text-[14px]">
              <span className="b2-num w-6 text-b2-suave">{l.posicao}º</span>
              <span className="min-w-0 flex-1 truncate">{primeiroNome(l.nome)}</span>
              <span className="b2-num">{t.metrica === 'evolucao' && l.evolucao != null ? `${l.evolucao >= 0 ? '+' : ''}${l.evolucao}%` : reais(l.valor)}</span>
            </li>
          ))}
        </ol>
      )}
      {t.premio && <p className="mt-2 text-[13px] text-b2-suave">Prêmio: <strong className="text-b2-texto">{t.premio}</strong></p>}
    </Link>
  )
}

function capitalizar(x: string) {
  return x.charAt(0).toUpperCase() + x.slice(1)
}
