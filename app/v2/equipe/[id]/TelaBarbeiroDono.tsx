import Link from 'next/link'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, variacao, pct } from '@/lib/bm2/formato'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import Cabecalho from '@/components/bm2/Cabecalho'
import Anel from '@/components/bm2/Anel'
import GraficoMes from '@/components/bm2/GraficoMes'
import Historico from '@/components/bm2/Historico'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import Icone from '@/components/bm2/Icone'
import type { PainelDono, BarbeiroPainel } from '@/lib/bm2/dono'
import type { ResumoNivel, Missao, Medalha } from '@/lib/bm2/conquistas'
import { CartaoNivel, CartaoMissoes, CartaoMedalhas } from '@/components/bm2/Conquistas'
import type { Sonho, ProjecaoSonho } from '@/lib/bm2/sonho'
import type { Elogio } from '@/lib/bm2/fase3'
import ApoioSonho from './ApoioSonho'

export default function TelaBarbeiroDono({ p, b, conquistas, sonho = null, elogios = [], totalElogios = 0 }: {
  p: PainelDono
  b: BarbeiroPainel
  conquistas: { nivel: ResumoNivel; missoes: Missao[]; medalhas: Medalha[] }
  sonho?: (Sonho & { projecao: ProjecaoSonho }) | null
  elogios?: (Elogio & { deNome: string })[]
  totalElogios?: number
}) {

  const s = b.situacao
  const posicao = p.equipe.findIndex((x) => x.id === b.id) + 1
  const delta = variacao(b.valor, b.anterior)
  const sobe = b.valor >= b.anterior
  const link2 = `${SITE}/b2/${b.codigo}`

  return (
    <main className="b2-entra">
      <Cabecalho titulo={b.nome} subtitulo={`${posicao}º de ${p.equipe.length} · ${p.ciclo.label}`} voltar="/v2/equipe" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao b2-brilho flex flex-col items-center overflow-hidden p-5 text-center">
          <Anel valor={b.valor} situacao={s} tamanho={184}>
            <div>
              <p className="text-[12px] text-b2-suave">{p.modo.rotuloBase === 'comissão' ? 'Comissão no mês' : 'Faturamento no mês'}</p>
              <p className="b2-num text-[28px] font-extrabold leading-tight">{reais(b.valor)}</p>
              <p className="text-[12px] font-semibold text-b2-ouro-texto">
                {s.atingida ? `${NOMES_FAIXA[s.atingida]} ✓` : s.temMeta ? `${pct(s.pctProxima)} do ${s.proxima ? NOMES_FAIXA[s.proxima.nome] : ''}` : 'Sem meta'}
              </p>
            </div>
          </Anel>
          {delta && (
            <p className={`mt-3 inline-flex items-center gap-1 text-[13px] font-semibold ${sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
              <Icone nome={sobe ? 'subiu' : 'desceu'} tamanho={16} />
              {delta} vs o mesmo ponto {p.casa.labelAnterior ? `de ${p.casa.labelAnterior}` : 'do mês passado'}
            </p>
          )}
          {s.proxima ? (
            <p className="mt-3 w-full rounded-xl bg-b2-sup2 px-3 py-3 text-left text-[15px] leading-snug">
              Faltam <strong className="b2-num">{reais(s.falta)}</strong> para o {NOMES_FAIXA[s.proxima.nome]}.
              {b.trabalho.restantes > 0 && <> São <strong className="b2-num text-b2-ouro-texto">{reais(b.porDia)}</strong> por dia de trabalho.</>}
            </p>
          ) : s.temMeta ? (
            <p className="mt-3 flex w-full items-center gap-2 rounded-xl bg-b2-bom/15 px-3 py-2.5 text-[14px] font-semibold text-b2-bom-texto">
              <Icone nome="ok" tamanho={18} />Bateu a maior faixa do mês
            </p>
          ) : null}
        </section>

        <section className="grid grid-cols-3 gap-2 text-center">
          <Numero rotulo="Atendimentos" valor={String(b.atendimentos)} />
          <Numero rotulo="No ritmo" valor={b.sequencia > 0 ? `${b.sequencia}×` : '—'} dica="lançamentos seguidos" />
          <Numero rotulo={p.campanha ? 'Pontos' : 'Hoje'} valor={p.campanha ? String(b.pontos) : b.hoje > 0 ? `+${reais(b.hoje)}` : '—'} />
        </section>

        {b.projecao && !b.projecao.cicloFechado && b.projecao.esperado > 0 && (
          <p className="b2-cartao p-4 text-[13px] text-b2-suave">
            No ritmo de agora, {b.nome.split(' ')[0]} fecha o mês perto de <strong className="b2-num text-b2-texto">{reais(b.projecao.esperado)}</strong>. É uma estimativa.
          </p>
        )}

        {p.calendario.dias.length > 1 && b.curva.length > 0 && (
          <section className="b2-cartao p-4">
            <h2 className="b2-titulo mb-3 text-[17px] font-bold">O mês dele</h2>
            <GraficoMes
              dias={p.calendario.dias.map((d) => d.iso)}
              curva={b.curva}
              reta={b.reta}
              nomeReta={s.proxima ? NOMES_FAIXA[s.proxima.nome] : s.topo ? NOMES_FAIXA[s.topo.nome] : null}
              titulo={p.modo.rotuloBase === 'comissão' ? 'Comissão acumulada' : 'Faturamento acumulado'}
            />
          </section>
        )}

        <CartaoMissoes missoes={conquistas.missoes} titulo="Missões dele no mês" />
        <CartaoNivel n={conquistas.nivel} titulo="Nível" />
        <CartaoMedalhas medalhas={conquistas.medalhas} />

        {sonho && (
          <section className="b2-cartao p-4">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Meta dos sonhos</p>
            <h2 className="b2-titulo mt-1 text-[18px] font-bold">{sonho.titulo}</h2>
            <div className="mt-3 h-2 rounded-full bg-b2-sup3"><div className="h-full rounded-full bg-b2-ouro-dado" style={{ width: `${sonho.projecao.pct}%` }} /></div>
            <p className="mt-2 text-[13px] text-b2-suave">
              {sonho.projecao.completo
                ? 'Chegou lá! 🎉'
                : <>Guardou <span className="b2-num text-b2-texto">{reais(sonho.guardado)}</span> de <span className="b2-num text-b2-texto">{reais(sonho.valorAlvo)}</span> ({sonho.projecao.pct}%){sonho.projecao.quando ? ` · no ritmo dele, chega em ${sonho.projecao.quando}` : ''}.</>}
            </p>
            <p className="mt-2 text-[12px] text-b2-fraco">Ele escolheu mostrar para você. O BarberMeta não calcula comissão: o valor guardado é o que ele mesmo anota.</p>
            <ApoioSonho barbeiroId={b.id} inicial={sonho.apoioDono} nome={b.nome.split(' ')[0]} />
          </section>
        )}

        <section className="b2-cartao p-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="b2-titulo text-[17px] font-bold">Elogios dos colegas</h2>
            <span className="b2-num text-[13px] text-b2-suave">{totalElogios} em 60 dias</span>
          </div>
          {elogios.length === 0 ? (
            <p className="mt-2 text-[13px] text-b2-suave">Nenhum elogio ainda. Os barbeiros elogiam uns aos outros pela tela deles (até 3 por semana).</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {elogios.map((e) => (
                <li key={e.id} className="rounded-xl bg-b2-sup2 px-3 py-2.5">
                  <p className="text-[14px] font-semibold">{e.motivo}</p>
                  {e.texto && <p className="mt-0.5 text-[13px] text-b2-suave">“{e.texto}”</p>}
                  <p className="mt-1 text-[12px] text-b2-fraco">de {e.deNome} · {new Date(e.criadoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', timeZone: 'America/Sao_Paulo' })}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {b.historico.length > 1 && (
          <section className="b2-cartao p-4">
            <Historico meses={b.historico} />
          </section>
        )}

        <section className="b2-cartao p-4">
          <h2 className="font-semibold">Tela do {b.nome.split(' ')[0]}</h2>
          <p className="mt-1 text-[13px] text-b2-suave">A tela nova do barbeiro, com o anel da meta, o ritmo do dia e quem está logo à frente.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/b2/${b.codigo}`} className="b2-botao-2" target="_blank"><Icone nome="olho" tamanho={16} />Ver como ele vê</Link>
            <BotaoCopiar texto={link2} />
          </div>
        </section>
      </div>
    </main>
  )
}

function Numero({ rotulo, valor, dica }: { rotulo: string; valor: string; dica?: string }) {
  return (
    <div className="b2-cartao px-2 py-3" title={dica}>
      <p className="b2-num text-[18px] font-bold">{valor}</p>
      <p className="text-[11px] text-b2-suave">{rotulo}</p>
    </div>
  )
}
