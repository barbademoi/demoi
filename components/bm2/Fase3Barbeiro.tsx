import Link from 'next/link'
import { reais, primeiroNome, dataCurta } from '@/lib/bm2/formato'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { ExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import Icone from './Icone'
import TermometroPergunta from './TermometroPergunta'

/** Cartões da fase 3 na tela do barbeiro (sonho, temporada, elogios, termômetro, ano passado, loja). */

export function CartaoSonhoBarbeiro({ x, raiz }: { x: ExtrasBarbeiro; raiz: string }) {
  const s = x.sonho
  if (!s) {
    return (
      <Link href={`${raiz}/sonho`} className="b2-cartao flex items-center gap-3 p-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="estrela" tamanho={22} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Qual é o seu sonho?</span>
          <span className="block text-[13px] text-b2-suave">Moto, viagem, reserva… veja em quanto tempo chega lá.</span>
        </span>
        <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
      </Link>
    )
  }
  const p = s.projecao
  return (
    <Link href={`${raiz}/sonho`} className="b2-cartao block p-4" aria-label={`Meta dos sonhos: ${s.titulo}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Meta dos sonhos</p>
          <p className="truncate text-[17px] font-bold">{s.titulo}</p>
        </div>
        <span className="b2-num shrink-0 text-[22px] font-extrabold">{p.pct}%</span>
      </div>
      <div className="mt-2 h-2.5 rounded-full bg-b2-sup3">
        <div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${Math.max(2, p.pct)}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-b2-suave">
        {p.completo
          ? 'Chegou lá! Hora de realizar.'
          : <>Guardado <span className="b2-num text-b2-texto">{reais(s.guardado)}</span> de <span className="b2-num">{reais(s.valorAlvo)}</span>{p.quando ? <> · chega em <strong className="text-b2-texto">{p.quando}</strong></> : ' · defina quanto guarda por mês'}</>}
      </p>
      {s.apoioDono && (
        <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-b2-ouro/10 px-3 py-2 text-[13px]">
          <Icone nome="presente" tamanho={14} className="mt-0.5 shrink-0 text-b2-ouro-texto" />
          <span><strong>Da barbearia:</strong> {s.apoioDono}</span>
        </p>
      )}
    </Link>
  )
}

export function CartaoTemporadaBarbeiro({ x, rotulo }: { x: ExtrasBarbeiro; rotulo: string }) {
  const tp = x.temporada
  if (!tp) return null
  const { t, estado, eu } = tp
  const porEvolucao = t.metrica === 'evolucao'
  return (
    <section className="b2-cartao b2-brilho p-4" aria-labelledby="t-temporada">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Temporada</p>
          <h2 id="t-temporada" className="truncate text-[17px] font-bold">{t.nome}</h2>
        </div>
        <span className="shrink-0 rounded-full bg-b2-sup3 px-3 py-1 text-[12px] font-semibold">
          {estado.fase === 'antes' ? `Começa ${dataCurta(t.inicio)}` : estado.fase === 'rolando' ? (estado.diasRestantes === 0 ? 'Último dia' : `Faltam ${estado.diasRestantes} dias`) : 'Acabou'}
        </span>
      </div>
      {t.premio && <p className="mt-1 flex items-center gap-1.5 text-[13px] text-b2-suave"><Icone nome="trofeu" tamanho={14} className="text-b2-ouro-texto" />Prêmio: <strong className="text-b2-texto">{t.premio}</strong></p>}
      <p className="mt-1 text-[12px] text-b2-fraco">{porEvolucao ? 'Ganha quem mais crescer contra o próprio ritmo de antes.' : `Ganha quem somar mais ${rotulo} no período.`}</p>
      {estado.fase !== 'antes' && (
        <div className="mt-3 flex items-baseline gap-3">
          {eu.posicao != null && <span className="b2-num text-[30px] font-extrabold">{eu.posicao}º<span className="text-[14px] font-semibold text-b2-suave"> de {tp.total}</span></span>}
          <span className="text-[14px] text-b2-suave">
            Você: <span className="b2-num font-semibold text-b2-texto">{reais(eu.valor)}</span>
            {porEvolucao && eu.evolucao != null && <span className="b2-num"> · {eu.evolucao >= 0 ? '+' : ''}{eu.evolucao}%</span>}
          </span>
        </div>
      )}
      {estado.fase !== 'antes' && tp.ranking && tp.ranking.length > 1 && (
        <ol className="mt-3 space-y-1.5">
          {tp.ranking.slice(0, 5).map((l) => (
            <li key={`${l.posicao}-${l.nome}`} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[14px] ${l.souEu ? 'bg-b2-ouro/10 font-semibold' : ''}`}>
              <span className="b2-num w-6 text-b2-suave">{l.posicao}º</span>
              <span className="min-w-0 flex-1 truncate">{l.souEu ? 'Você' : primeiroNome(l.nome)}</span>
              {l.valor != null && <span className="b2-num">{porEvolucao && l.evolucao != null ? `${l.evolucao >= 0 ? '+' : ''}${l.evolucao}%` : reais(l.valor)}</span>}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export function CartaoElogiosBarbeiro({ x, raiz }: { x: ExtrasBarbeiro; raiz: string }) {
  const e = x.elogios
  if (!e) return null
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-elogios">
      <h2 id="t-elogios" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="conversa" tamanho={18} className="text-b2-ouro-texto" />Elogios da equipe</h2>
      {e.recebidos.length === 0 ? (
        <p className="mt-1 text-[13px] text-b2-suave">Nenhum elogio nos últimos 30 dias. Que tal começar elogiando alguém?</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {e.recebidos.slice(0, 3).map((r, i) => (
            <li key={i} className="rounded-xl bg-b2-sup2 px-3 py-2">
              <p className="text-[14px]"><strong>{primeiroNome(r.de)}</strong>: {r.motivo}</p>
              {r.texto && <p className="text-[13px] text-b2-suave">&ldquo;{r.texto}&rdquo;</p>}
            </li>
          ))}
        </ul>
      )}
      {e.podeEnviar ? (
        <Link href={`${raiz}/elogiar`} className="b2-botao-2 mt-3 w-full"><Icone nome="estrela" tamanho={18} />Elogiar um colega</Link>
      ) : (
        <p className="mt-3 text-[12px] text-b2-fraco">Você já mandou os 3 elogios da semana. Na segunda libera de novo.</p>
      )}
    </section>
  )
}

export function CartaoTermometroBarbeiro({ x, codigo }: { x: ExtrasBarbeiro; codigo: string }) {
  if (!x.termometro || x.termometro.respondeu) return null
  return <TermometroPergunta codigo={codigo} />
}

export function LinhaAnoPassado({ x, rotulo }: { x: ExtrasBarbeiro; rotulo: string }) {
  const a = x.anoPassado
  if (!a) return null
  return (
    <section className="b2-cartao p-4" aria-labelledby="t-ano">
      <h2 id="t-ano" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="calendario" tamanho={18} className="text-b2-ouro-texto" />{capitalizar(nomeMes(a.mes))} do ano passado</h2>
      <p className="mt-1 text-[14px] text-b2-suave">
        Em {nomeMes(a.mes)} de {a.ano} você fechou com <strong className="b2-num text-b2-texto">{reais(a.cheio)}</strong> de {rotulo}.
        {a.pct != null && <> No mesmo ponto do mês eram uns <span className="b2-num">{reais(a.mesmoPonto)}</span>: você está <strong className={`b2-num ${a.pct >= 0 ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{a.pct >= 0 ? '+' : ''}{a.pct}%</strong>.</>}
      </p>
    </section>
  )
}

export function CartaoLojaBarbeiro({ x, raiz }: { x: ExtrasBarbeiro; raiz: string }) {
  const l = x.loja
  if (!l) return null
  return (
    <Link href={`${raiz}/loja`} className="b2-cartao flex items-center gap-3 p-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="presente" tamanho={22} /></span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Loja de prêmios</span>
        <span className="block text-[13px] text-b2-suave">
          Você tem <span className="b2-num text-b2-texto">{l.saldo}</span> pts para trocar · {l.premios} {l.premios === 1 ? 'prêmio' : 'prêmios'}
        </span>
      </span>
      <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
    </Link>
  )
}

function capitalizar(x: string) {
  return x.charAt(0).toUpperCase() + x.slice(1)
}
