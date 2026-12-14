import Link from 'next/link'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, reaisCurto, variacao, primeiroNome, dataPorExtenso, quandoFoi, pct } from '@/lib/bm2/formato'
import Cabecalho from '@/components/bm2/Cabecalho'
import BarraFaixas from '@/components/bm2/BarraFaixas'
import GraficoMes from '@/components/bm2/GraficoMes'
import Avatar from '@/components/bm2/Avatar'
import AneisTriplos, { type InfoAnel } from '@/components/bm2/AneisTriplos'
import CartoesKpi, { porDiaDoAcumulado, type Kpi } from '@/components/bm2/CartoesKpi'
import Icone from '@/components/bm2/Icone'
import type { PainelDono, BarbeiroPainel } from '@/lib/bm2/dono'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { AnoPassado, DiagnosticoSalvo } from '@/lib/bm2/fase3'
import { CartaoDiagnostico, CartaoAnoPassado } from '@/components/bm2/Fase3Dono'
import OfertaAppsCard from '@/components/apps/OfertaAppsCard'
import CartaoPrimeirosPassos from '@/components/bm2/CartaoPrimeirosPassos'
import type { ResumoPassos } from '@/lib/bm2/passos'
import { CartaoPartes } from '@/components/bm2/PartesFaturamento'
import type { Partes } from '@/lib/bm2/partesFaturamento'

export interface ExtrasHoje {
  diagnostico: DiagnosticoSalvo | null
  anoPassado: AnoPassado | null
  passos: ResumoPassos | null
  /** A última mensagem do gerente para o dono (dos últimos 2 dias). */
  gerente?: { titulo: string; corpo: string; naoLidas: number } | null
  /** De onde vem o faturamento: o último mês com o relatório do sistema salvo. */
  partes?: { mes: number; partes: Partes; extras: boolean } | null
}

export default function TelaHoje({ p, x }: { p: PainelDono; x: ExtrasHoje }) {

  const { casa, calendario, equipe, modo } = p
  const sit = casa.situacao
  const delta = variacao(casa.valor, casa.anterior)
  const subiu = casa.valor >= casa.anterior
  const hojeAberto = calendario.indiceHoje >= 0 && calendario.dias[calendario.indiceHoje]?.aberto
  const quando = quandoFoi(casa.ultimoLancamento)

  // Quem está bem atrás do ritmo da 1ª faixa, depois de alguns dias de trabalho.
  const atrasados = equipe
    .filter((b) => b.situacao.temMeta && b.trabalho.feitos >= 3 && b.ritmo.esperado > 0 && b.ritmo.razao < 0.8)
    .sort((a, b) => a.ritmo.razao - b.ritmo.razao)
    .slice(0, 3)
  const subiramHoje = equipe.filter((b) => b.hoje > 0).sort((a, b) => b.hoje - a.hoje).slice(0, 3)
  const emSequencia = equipe.filter((b) => b.sequencia >= 3).sort((a, b) => b.sequencia - a.sequencia).slice(0, 3)

  // Os três anéis: mês da casa, hoje e equipe no ritmo.
  const comRitmo = equipe.filter((b) => b.situacao.temMeta && b.ritmo.esperado > 0)
  const noRitmo = comRitmo.filter((b) => b.ritmo.razao >= 1).length
  const lancaramHoje = equipe.filter((b) => b.hoje > 0).length
  const aneis: InfoAnel[] = [
    {
      rotulo: 'Mês da casa',
      fracao: sit.topo ? casa.valor / sit.topo.alvo : 0,
      texto: pct(sit.pctTopo),
      detalhe: sit.topo ? `do ${NOMES_FAIXA[sit.topo.nome]}` : undefined,
    },
    casa.porDia > 0
      ? { rotulo: 'Hoje', fracao: casa.hoje / casa.porDia, texto: pct((casa.hoje / casa.porDia) * 100), detalhe: `${reaisCurto(casa.hoje)} de ${reaisCurto(casa.porDia)}` }
      : { rotulo: 'Hoje', fracao: casa.hoje > 0 ? 1 : 0, texto: reaisCurto(casa.hoje), detalhe: 'lançado hoje' },
    comRitmo.length > 0
      ? { rotulo: 'Equipe no ritmo', fracao: noRitmo / comRitmo.length, texto: `${noRitmo} de ${comRitmo.length}`, detalhe: 'barbeiros' }
      : { rotulo: 'Lançaram hoje', fracao: equipe.length ? lancaramHoje / equipe.length : 0, texto: `${lancaramHoje} de ${equipe.length}`, detalhe: 'barbeiros' },
  ]

  // Cartões de número.
  const diarios = porDiaDoAcumulado(casa.curva)
  const feitos = Math.max(1, calendario.trabalho.feitos)
  const kpis: Kpi[] = []
  if (casa.valor > 0) kpis.push({ id: 'k-media', rotulo: 'Média por dia', valor: reais(casa.valor / feitos), detalhe: `${calendario.trabalho.feitos} dias de trabalho`, serie: diarios.slice(-14) })
  if (sit.proxima && calendario.trabalho.restantes > 0) kpis.push({ id: 'k-falta', rotulo: 'Falta por dia', valor: reais(casa.porDia), detalhe: `para o ${NOMES_FAIXA[sit.proxima.nome]} · ${calendario.trabalho.restantes} dias` })
  if (casa.fonte === 'faturamento' && casa.atendimentos > 0) kpis.push({ id: 'k-ticket', rotulo: 'Ticket médio', valor: reais(casa.valor / casa.atendimentos), detalhe: `${casa.atendimentos} atendimentos` })
  if (casa.projecao && !casa.projecao.cicloFechado && casa.projecao.esperado > 0) kpis.push({ id: 'k-previsao', rotulo: 'Previsão do mês', valor: reaisCurto(casa.projecao.esperado), detalhe: casa.projecao.confianca === 'baixa' ? 'estimativa, poucos dias' : 'no ritmo de agora' })

  return (
    <main className="b2-entra">
      <Cabecalho
        titulo={p.barbearia.nome}
        subtitulo={`${capitalizar(dataPorExtenso(calendario.hojeIso))} · ${p.ciclo.label}`}
        direita={
          <Link href="/v2/gerente" aria-label="Gerente: mensagens e perguntas" className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-sup2 text-b2-ouro-texto ring-1 ring-b2-borda">
            <Icone nome="conversa" />
            {(x.gerente?.naoLidas ?? 0) > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-b2-alerta px-1 text-[11px] font-bold text-white">{x.gerente!.naoLidas}</span>}
          </Link>
        }
      />

      <div className="flex flex-col gap-4 px-4 b2-duas">
        {/* No celular as duas colunas somem (display: contents) e cada cartão
            segue a ordem de sempre (order-N). No computador viram duas colunas. */}
        <div className="contents lg:block lg:space-y-4">
        {/* ── A mensagem do gerente ── */}
        {x.gerente && (
          <Link href="/v2/gerente" className="order-first lg:order-none b2-cartao flex items-start gap-3 p-4" aria-label="Abrir o gerente">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="brilho" tamanho={20} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-semibold uppercase tracking-wide text-b2-ouro-texto">Seu gerente{x.gerente.naoLidas > 0 ? ` · ${x.gerente.naoLidas} ${x.gerente.naoLidas === 1 ? 'nova' : 'novas'}` : ''}</span>
              <span className="mt-0.5 block text-[15px] font-bold leading-snug">{x.gerente.titulo}</span>
              <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-b2-suave">{x.gerente.corpo}</span>
            </span>
            <Icone nome="seta" tamanho={18} className="mt-1 shrink-0 text-b2-fraco" />
          </Link>
        )}

        {/* ── O mês da casa ── */}
        <section className="order-1 lg:order-none b2-cartao b2-brilho overflow-hidden p-5" aria-labelledby="t-casa">
          <h2 id="t-casa" className="text-[13px] font-semibold text-b2-suave">
            {casa.fonte === 'faturamento' ? 'Faturamento da casa no mês' : `Total da equipe no mês (${modo.rotuloBase})`}
          </h2>
          <p className="b2-num b2-metal mt-1 text-[40px] font-extrabold leading-none">{reais(casa.valor)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            {delta && (
              <span className={`inline-flex items-center gap-1 font-semibold ${subiu ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
                <Icone nome={subiu ? 'subiu' : 'desceu'} tamanho={16} />
                {delta} vs o mesmo ponto {casa.labelAnterior ? `de ${casa.labelAnterior}` : 'do mês passado'}
              </span>
            )}
            {casa.hoje > 0 && <span className="text-b2-suave">+{reais(casa.hoje)} hoje</span>}
          </div>

          {sit.temMeta ? (
            <div className="mt-5">
              <div className="mb-5">
                <AneisTriplos id="hoje-aneis" aneis={aneis} tamanho={136} />
              </div>
              <BarraFaixas valor={casa.valor} situacao={sit} />
              <RitmoDoDia
                falta={sit.falta}
                porDia={casa.porDia}
                restantes={calendario.trabalho.restantes}
                proxima={sit.proxima ? NOMES_FAIXA[sit.proxima.nome] : null}
                bateuTopo={!sit.proxima && !!sit.topo}
              />
            </div>
          ) : (
            <Link href="/v2/metas/editar" className="b2-botao mt-4 w-full">Cadastrar as metas do mês</Link>
          )}

          {casa.projecao && !casa.projecao.cicloFechado && casa.projecao.esperado > 0 && (
            <p className="mt-4 border-t border-b2-borda pt-3 text-[13px] text-b2-suave">
              No ritmo de agora, o mês fecha perto de{' '}
              <strong className="b2-num text-b2-texto">{reais(casa.projecao.esperado)}</strong>
              {casa.projecao.conservador != null && casa.projecao.otimista != null && (
                <> (entre {reais(casa.projecao.conservador)} e {reais(casa.projecao.otimista)})</>
              )}
              . É uma estimativa{casa.projecao.confianca === 'baixa' ? ' ainda com poucos dias' : ''}.
            </p>
          )}
        </section>

        {/* ── Números do mês ── */}
        {kpis.length > 0 && <CartoesKpi itens={kpis} className="order-3 lg:order-none" />}

        {/* ── Gráfico ── */}
        {calendario.dias.length > 1 && casa.curva.length > 0 && (
          <section className="order-8 lg:order-none b2-cartao p-4" aria-labelledby="t-grafico">
            <h2 id="t-grafico" className="b2-titulo mb-3 text-[17px] font-bold">Como o mês está andando</h2>
            <GraficoMes
              dias={calendario.dias.map((d) => d.iso)}
              curva={casa.curva}
              reta={casa.reta}
              nomeReta={casa.alvoReta ? NOMES_FAIXA[casa.alvoReta.nome] : null}
              estimativa={casa.curvaMedida && casa.fonte === 'faturamento'}
              titulo={casa.fonte === 'faturamento' ? 'Faturamento acumulado' : 'Acumulado da equipe'}
            />
          </section>
        )}

        {/* ── Equipe ── */}
        {equipe.length > 0 && (
          <section className="order-12 lg:order-none b2-cartao p-4" aria-labelledby="t-equipe">
            <div className="flex items-center justify-between">
              <h2 id="t-equipe" className="b2-titulo text-[17px] font-bold">Equipe</h2>
              <Link href="/v2/equipe" className="text-[13px] font-semibold text-b2-ouro-texto">Ver todos</Link>
            </div>
            <ol className="mt-3 space-y-3">
              {equipe.slice(0, 5).map((b, i) => (
                <LinhaEquipe key={b.id} b={b} posicao={i + 1} />
              ))}
            </ol>
          </section>
        )}

        {/* ── Campanha e prêmios ── */}
        {((p.campanha && p.campanha.ranking.length > 0) || (p.premiacao && p.premiacao.jaGarantido > 0)) && (
          <section className="order-[13] lg:order-none grid grid-cols-1 gap-4 sm:grid-cols-2">
            {p.campanha && p.campanha.ranking.length > 0 && (
              <div className="b2-cartao p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="trofeu" tamanho={18} className="text-b2-ouro-texto" />Campanha de pontos</h2>
                <ol className="mt-3 space-y-2 text-[14px]">
                  {p.campanha.ranking.slice(0, 3).map((r, i) => (
                    <li key={r.id} className="flex items-center justify-between gap-2">
                      <span className="truncate"><span className="text-b2-fraco">{i + 1}º</span> {primeiroNome(r.nome)}</span>
                      <span className="b2-num font-semibold">{r.pontos} pts</span>
                    </li>
                  ))}
                </ol>
                <Link href="/v2/pontos" className="mt-3 inline-block text-[13px] font-semibold text-b2-ouro-texto">Ver os pontos da equipe</Link>
              </div>
            )}
            {p.premiacao && p.premiacao.jaGarantido > 0 && (
              <div className="b2-cartao p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="presente" tamanho={18} className="text-b2-ouro-texto" />Prêmios já garantidos</h2>
                <p className="b2-num mt-2 text-[26px] font-extrabold">{reais(p.premiacao.jaGarantido)}</p>
                <p className="text-[13px] text-b2-suave">Somando os prêmios que você definiu e que a equipe já conquistou neste mês.</p>
              </div>
            )}
          </section>
        )}

        </div>
        <div className="contents lg:block lg:space-y-4">
          <CartaoPrimeirosPassos passos={x.passos} className="order-first lg:order-none" />
        {/* ── Lançar ── */}
        <section className="order-2 lg:order-none b2-cartao flex items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {calendario.lancouHoje ? 'Lançamento de hoje feito' : hojeAberto ? 'Falta lançar hoje' : 'Hoje a casa está fechada'}
            </p>
            <p className="text-[13px] text-b2-suave">{quando ? `Último: ${quando}` : 'Nenhum lançamento neste mês ainda'}</p>
          </div>
          <Link href="/v2/lancar" className="b2-botao shrink-0">
            <Icone nome="somar" tamanho={18} />
            Lançar
          </Link>
        </section>

        <div className="order-3 lg:order-none"><CartaoDiagnostico d={x.diagnostico} /></div>
        {/* ── De onde vem o faturamento ── */}
        {x.partes && (
          <CartaoPartes href="/v2/faturamento" rotulo={nomeMes(x.partes.mes)} partes={x.partes.partes} comExtras={x.partes.extras} className="order-5 lg:order-none" />
        )}
        {/* ── Retrospectiva (primeira semana do mês) ── */}
        {calendario.indiceHoje >= 0 && calendario.indiceHoje <= 6 && (
          <Link href="/v2/retrospectiva" className="order-4 lg:order-none b2-cartao b2-brilho flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="filme" tamanho={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Retrospectiva de {nomeMes(p.ciclo.mes - 1)} pronta</span>
              <span className="block text-[13px] text-b2-suave">Os destaques do mês para mandar no grupo</span>
            </span>
            <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
          </Link>
        )}

        {/* ── Pergunte ── */}
        <section className="order-6 lg:order-none b2-cartao p-4" aria-labelledby="t-pergunte">
          <div className="mb-3 flex items-center gap-2">
            <Icone nome="brilho" tamanho={18} className="text-b2-ouro-texto" />
            <h2 id="t-pergunte" className="font-semibold">Pergunte ao BarberMeta</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Link href={`/v2/pergunte?q=${encodeURIComponent('Resumo da semana em 1 minuto')}`} className="rounded-xl bg-b2-sup2 px-3 py-3 text-[14px] font-semibold leading-tight">
              Semana em 1 minuto
              <span className="mt-0.5 block text-[12px] font-normal text-b2-suave">3 fatos e 1 ação</span>
            </Link>
            <Link href={`/v2/pergunte?q=${encodeURIComponent('Onde está escapando dinheiro?')}`} className="rounded-xl bg-b2-sup2 px-3 py-3 text-[14px] font-semibold leading-tight">
              Onde escapa dinheiro?
              <span className="mt-0.5 block text-[12px] font-normal text-b2-suave">ticket de cada um</span>
            </Link>
          </div>
        </section>

        {x.anoPassado?.casa && <div className="order-9 lg:order-none"><CartaoAnoPassado a={x.anoPassado} rotulo={modo.rotuloBase} /></div>}
        {/* ── Atenção ── */}
        {atrasados.length > 0 && (
          <section className="order-10 lg:order-none b2-cartao p-4" aria-labelledby="t-atencao">
            <h2 id="t-atencao" className="flex items-center gap-2 text-[15px] font-bold text-b2-alerta-texto">
              <Icone nome="alerta" tamanho={18} />
              Precisam de uma conversa
            </h2>
            <ul className="mt-3 space-y-2">
              {atrasados.map((b) => (
                <li key={b.id}>
                  <Link href={`/v2/equipe/${b.id}`} className="flex items-center gap-3 rounded-xl bg-b2-sup2 p-3">
                    <Avatar nome={b.nome} foto={b.foto} tamanho={36} />
                    <div className="min-w-0 flex-1 text-[13px]">
                      <p className="font-semibold text-b2-texto">
                        {b.valor > 0 ? `${primeiroNome(b.nome)} está ${pct((1 - b.ritmo.razao) * 100)} atrás do ritmo` : `${primeiroNome(b.nome)} ainda não tem lançamento no mês`}
                      </p>
                      <p className="text-b2-suave">
                        {b.situacao.proxima
                          ? <>Precisa de <span className="b2-num">{reais(b.porDia)}</span> por dia para o {NOMES_FAIXA[b.situacao.proxima.nome]}</>
                          : 'Já bateu a última faixa'}
                      </p>
                    </div>
                    <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* ── Destaques ── */}
        {(subiramHoje.length > 0 || emSequencia.length > 0) && (
          <section className="order-11 lg:order-none grid grid-cols-1 gap-4 sm:grid-cols-2">
            {subiramHoje.length > 0 && (
              <div className="b2-cartao p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="subiu" tamanho={18} className="text-b2-bom-texto" />Quem mais subiu hoje</h2>
                <ul className="mt-3 space-y-2 text-[14px]">
                  {subiramHoje.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{primeiroNome(b.nome)}</span>
                      <span className="b2-num font-semibold">+{reais(b.hoje)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {emSequencia.length > 0 && (
              <div className="b2-cartao p-4">
                <h2 className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="fogo" tamanho={18} className="text-b2-ouro-texto" />No ritmo seguido</h2>
                <ul className="mt-3 space-y-2 text-[14px]">
                  {emSequencia.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{primeiroNome(b.nome)}</span>
                      <span className="text-b2-suave"><span className="b2-num font-semibold text-b2-texto">{b.sequencia}</span> lançamentos</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        </div>

        <OfertaAppsCard onde="barbermeta" tema="b2" className="order-[14] lg:order-none lg:col-span-2" />
        <p className="order-last pb-2 pt-1 text-center lg:col-span-2 text-[12px] text-b2-fraco">
          BarberMeta 2.0 · os mesmos números do seu painel de sempre
        </p>
      </div>
    </main>
  )
}

function RitmoDoDia({ falta, porDia, restantes, proxima, bateuTopo }: { falta: number; porDia: number; restantes: number; proxima: string | null; bateuTopo: boolean }) {
  if (bateuTopo) {
    return (
      <p className="mt-3 flex items-center gap-2 rounded-xl bg-b2-bom/15 px-3 py-2.5 text-[14px] font-semibold text-b2-bom-texto">
        <Icone nome="ok" tamanho={18} />
        Bateram a maior faixa do mês!
      </p>
    )
  }
  if (!proxima) return null
  return (
    <div className="mt-3 rounded-xl bg-b2-sup2 px-3 py-3">
      <p className="text-[13px] text-b2-suave">Ritmo do dia</p>
      <p className="mt-0.5 text-[15px] leading-snug">
        Faltam <strong className="b2-num">{reais(falta)}</strong> para o {proxima}.
        {restantes > 0 ? (
          <> São <strong className="b2-num text-b2-ouro-texto">{reais(porDia)}</strong> por dia de trabalho ({Math.round(restantes)} {Math.round(restantes) === 1 ? 'dia' : 'dias'}).</>
        ) : (
          <> Não há mais dias de trabalho no mês.</>
        )}
      </p>
    </div>
  )
}

function LinhaEquipe({ b, posicao }: { b: BarbeiroPainel; posicao: number }) {
  const s = b.situacao
  const pctBarra = s.topo ? Math.min(100, (b.valor / s.topo.alvo) * 100) : 0
  return (
    <li>
      <Link href={`/v2/equipe/${b.id}`} className="flex items-center gap-3">
        <span className="b2-num w-5 text-center text-[13px] text-b2-fraco">{posicao}</span>
        <Avatar nome={b.nome} foto={b.foto} tamanho={36} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[14px] font-semibold">{primeiroNome(b.nome)}</span>
            <span className="b2-num text-[14px] font-semibold">{reais(b.valor)}</span>
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-b2-sup3">
            <div className="h-full rounded-full b2-enche-x" style={{ width: `${pctBarra}%` }} />
          </div>
          <p className="mt-1 text-[12px] text-b2-suave">
            {s.atingida ? `${NOMES_FAIXA[s.atingida]} ✓` : s.temMeta ? 'Nenhuma faixa ainda' : 'Sem meta'}
            {s.proxima ? ` · faltam ${reais(s.falta)} para o ${NOMES_FAIXA[s.proxima.nome]}` : ''}
          </p>
        </div>
      </Link>
    </li>
  )
}

function capitalizar(t: string) {
  return t.charAt(0).toUpperCase() + t.slice(1)
}
