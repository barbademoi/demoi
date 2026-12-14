/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, reaisCentavos, reaisCurto, variacao, primeiroNome, dataPorExtenso, pct, quandoFoi, nomeDoMes } from '@/lib/bm2/formato'
import { CartaoPartes } from '@/components/bm2/PartesFaturamento'
import type { Partes } from '@/lib/bm2/partesFaturamento'
import AneisTriplos, { type InfoAnel } from '@/components/bm2/AneisTriplos'
import BarraFaixas from '@/components/bm2/BarraFaixas'
import GraficoMes from '@/components/bm2/GraficoMes'
import Historico from '@/components/bm2/Historico'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import AtivarAvisos from '@/components/bm2/AtivarAvisos'
import { CartaoNivel, CartaoMissoes, CartaoMedalhas } from '@/components/bm2/Conquistas'
import { nomeMes } from '@/lib/bm2/retrospectiva'
import type { TelaBarbeiro } from '@/lib/bm2/barbeiro'
import type { ExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import { CartaoSonhoBarbeiro, LinhaAnoPassado } from '@/components/bm2/Fase3Barbeiro'

export interface UltimaDoGerente { titulo: string; corpo: string; naoLidas: number }

/** De onde vem o faturamento do barbeiro (último mês com o relatório salvo). */
export interface PartesDoBarbeiro { mes: number; partes: Partes; extras: boolean }

export default function TelaBarbeiroV2({ t, x, gerente = null, partes = null }: { t: TelaBarbeiro; x: ExtrasBarbeiro; gerente?: UltimaDoGerente | null; partes?: PartesDoBarbeiro | null }) {
  const s = t.situacao
  const nome = primeiroNome(t.barbeiro.nome)
  const delta = variacao(t.valor, t.anterior)
  const sobe = t.valor >= t.anterior
  const raiz = `/b2/${encodeURIComponent(t.barbeiro.codigo)}`
  const atrasoRitmo = t.ritmo.esperado > 0 ? t.ritmo.esperado - t.valor : 0
  const aneisBarbeiro: InfoAnel[] = [
    { rotulo: 'Mês', fracao: s.topo ? t.valor / s.topo.alvo : 0, texto: pct(s.pctTopo), detalhe: s.topo ? `do ${NOMES_FAIXA[s.topo.nome]}` : 'sem meta' },
    t.porDia > 0
      ? { rotulo: 'Hoje', fracao: t.hoje / t.porDia, texto: pct((t.hoje / t.porDia) * 100), detalhe: `de ${reaisCurto(t.porDia)}` }
      : { rotulo: 'Hoje', fracao: t.hoje > 0 ? 1 : 0, texto: reaisCurto(t.hoje), detalhe: 'lançado' },
    t.ritmo.esperado > 0
      ? { rotulo: 'Ritmo', fracao: t.ritmo.razao, texto: pct(t.ritmo.razao * 100), detalhe: 'do esperado' }
      : { rotulo: 'Sequência', fracao: Math.min(1, t.sequencia / 5), texto: String(t.sequencia), detalhe: 'no ritmo' },
  ]

  return (
    <main className="b2-entra">
      <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
        <Avatar nome={t.barbeiro.nome} foto={t.barbeiro.foto} tamanho={44} />
        <div className="min-w-0 flex-1">
          <h1 className="b2-titulo truncate text-[20px] font-bold leading-tight">Olá, {nome}</h1>
          <p className="truncate text-[13px] text-b2-suave">{capitalizar(dataPorExtenso(t.calendario.hojeIso))} · {t.barbearia.nome}</p>
        </div>
        <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="BarberMeta" width={32} height={32} className="b2-so-escuro h-8 w-8" />
        <img src="/marca/barbermeta-simbolo-fundo-claro.svg" alt="BarberMeta" width={32} height={32} className="b2-so-claro h-8 w-8" />
      </header>

      <div className="space-y-4 px-4">
        {/* ── A mensagem do gerente (pontos de ontem e missão do dia) ── */}
        {gerente && (
          <Link href={`${raiz}/mensagens`} className="b2-cartao flex items-start gap-3 p-4" aria-label="Abrir as mensagens do gerente">
            <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto">
              <Icone nome="brilho" tamanho={20} />
              {gerente.naoLidas > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-b2-alerta px-1 text-[11px] font-bold text-white">{gerente.naoLidas}</span>}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold leading-snug">{gerente.titulo}</span>
              <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-b2-suave">{gerente.corpo}</span>
            </span>
            <Icone nome="seta" tamanho={18} className="mt-1 shrink-0 text-b2-fraco" />
          </Link>
        )}

        {/* ── Minha meta ── */}
        <section className="b2-cartao b2-brilho flex flex-col items-center overflow-hidden p-5 text-center" aria-labelledby="t-minha">
          <h2 id="t-minha" className="sr-only">Minha meta do mês</h2>
          <AneisTriplos
            id="barbeiro-aneis"
            tamanho={252}
            traco={15}
            vertical
            aneis={aneisBarbeiro}
            centro={
              <div className="max-w-[150px]">
                <p className="text-[11px] leading-tight text-b2-suave">Sua {t.rotuloBase} no mês</p>
                <p className="b2-num b2-metal text-[26px] font-extrabold leading-tight">{reais(t.valor)}</p>
                <p className="text-[12px] font-semibold text-b2-ouro-texto">
                  {s.atingida ? `${NOMES_FAIXA[s.atingida]} ✓` : s.proxima ? `${pct(s.pctProxima)} do ${NOMES_FAIXA[s.proxima.nome]}` : 'Sem meta ainda'}
                </p>
              </div>
            }
          />

          {delta && (
            <p className={`mt-3 inline-flex items-center gap-1 text-[13px] font-semibold ${sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>
              <Icone nome={sobe ? 'subiu' : 'desceu'} tamanho={16} />
              {delta} vs o mesmo ponto {t.labelAnterior ? `de ${t.labelAnterior}` : 'do mês passado'}
            </p>
          )}
          {t.hoje > 0 && <p className="mt-1 text-[13px] text-b2-suave">+{reais(t.hoje)} no lançamento de hoje</p>}
          {t.divisao && (
            <div className="mt-3 w-full rounded-xl bg-b2-sup2 px-4 py-3 text-left" aria-label="Sua comissão do mês dividida">
              <div className="flex items-baseline justify-between gap-2 text-[14px]">
                <span className="text-b2-suave">Serviços</span>
                <b className="b2-num">{reaisCentavos(t.divisao.servicos)}</b>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2 text-[14px]">
                <span className="text-b2-suave">Produtos <span className="text-[12px]">({t.divisao.vendasProdutos} vendido{t.divisao.vendasProdutos === 1 ? '' : 's'})</span></span>
                <b className="b2-num">{reaisCentavos(t.divisao.produtos)}</b>
              </div>
              <p className="mt-1.5 text-[12px] text-b2-fraco">Pelo relatório do sistema salvo {quandoFoi(t.divisao.conferidoEm) ?? 'por último'}.</p>
            </div>
          )}
          {s.temMeta && (
            <div className="mt-4 w-full text-left">
              <BarraFaixas valor={t.valor} situacao={s} />
            </div>
          )}

          {s.proxima ? (
            <div className="mt-4 w-full rounded-xl bg-b2-sup2 px-4 py-3 text-left">
              <p className="text-[13px] text-b2-suave">Seu ritmo do dia</p>
              <p className="mt-0.5 text-[16px] leading-snug">
                Faltam <strong className="b2-num">{reais(s.falta)}</strong> para o {NOMES_FAIXA[s.proxima.nome]}.
                {t.trabalho.restantes > 0 ? (
                  <> São <strong className="b2-num text-b2-ouro-texto">{reais(t.porDia)}</strong> por dia de trabalho.</>
                ) : (
                  <> Último dia: vai com tudo!</>
                )}
              </p>
            </div>
          ) : s.temMeta ? (
            <p className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-b2-bom/15 px-3 py-3 text-[15px] font-semibold text-b2-bom-texto">
              <Icone nome="trofeu" tamanho={18} />Você bateu a maior faixa do mês!
            </p>
          ) : null}

          <div className="mt-3 flex w-full flex-wrap justify-center gap-2 text-[13px]">
            {t.ritmo.esperado > 0 && s.proxima && (
              t.ritmo.razao >= 1 ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-b2-bom/15 px-3 py-1.5 font-semibold text-b2-bom-texto"><Icone nome="ok" tamanho={14} />No ritmo</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-b2-alerta/15 px-3 py-1.5 font-semibold text-b2-alerta-texto"><Icone nome="alerta" tamanho={14} />{reais(atrasoRitmo)} atrás do ritmo</span>
              )
            )}
            {t.sequencia >= 2 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-b2-ouro/15 px-3 py-1.5 font-semibold text-b2-ouro-texto"><Icone nome="fogo" tamanho={14} />{t.sequencia} lançamentos seguidos no ritmo</span>
            )}
          </div>
        </section>

        {/* ── Quem está perto ── */}
        {t.rival && (
          <section className="b2-cartao p-4" aria-labelledby="t-rival">
            <div className="flex items-baseline justify-between">
              <h2 id="t-rival" className="b2-titulo text-[17px] font-bold">Sua posição</h2>
              <span className="text-[14px] text-b2-suave"><strong className="b2-num text-[22px] text-b2-texto">{t.rival.posicao}º</strong> de {t.rival.total}</span>
            </div>
            <ul className="mt-3 space-y-2 text-[14px]">
              {t.rival.acima ? (
                <li className="flex items-center gap-2 rounded-xl bg-b2-sup2 px-3 py-2.5">
                  <Icone nome="subiu" tamanho={18} className="shrink-0 text-b2-ouro-texto" />
                  <span>
                    {t.rival.acima.diferenca != null
                      ? <>Faltam <strong className="b2-num">{reais(t.rival.acima.diferenca + 1)}</strong> para passar {primeiroNome(t.rival.acima.nome)} ({t.rival.posicao - 1}º)</>
                      : <>Logo à frente: {primeiroNome(t.rival.acima.nome)} ({t.rival.posicao - 1}º)</>}
                  </span>
                </li>
              ) : (
                <li className="flex items-center gap-2 rounded-xl bg-b2-ouro/15 px-3 py-2.5 font-semibold text-b2-ouro-texto">
                  <Icone nome="trofeu" tamanho={18} className="shrink-0" />Você está em 1º. Segura a liderança!
                </li>
              )}
              {t.rival.abaixo && (
                <li className="flex items-center gap-2 px-3 py-1 text-b2-suave">
                  <Icone nome="desceu" tamanho={18} className="shrink-0" />
                  <span>
                    {t.rival.abaixo.diferenca != null
                      ? <>{primeiroNome(t.rival.abaixo.nome)} ({t.rival.posicao + 1}º) está <span className="b2-num">{reais(t.rival.abaixo.diferenca)}</span> atrás de você</>
                      : <>Logo atrás: {primeiroNome(t.rival.abaixo.nome)} ({t.rival.posicao + 1}º)</>}
                  </span>
                </li>
              )}
            </ul>
          </section>
        )}

        {t.projecao && !t.projecao.cicloFechado && t.projecao.esperado > 0 && (
          <p className="b2-cartao p-4 text-[14px] text-b2-suave">
            No seu ritmo de agora, você fecha o mês perto de <strong className="b2-num text-b2-texto">{reais(t.projecao.esperado)}</strong>. É uma estimativa: cada dia bom muda esse número.
          </p>
        )}

        <LinhaAnoPassado x={x} rotulo={t.rotuloBase} />

        {/* ── Retrospectiva (primeira semana do mês) ── */}
        {t.calendario.indiceHoje >= 0 && t.calendario.indiceHoje <= 6 && (
          <Link href={`${raiz}/retrospectiva`} className="b2-cartao flex items-center gap-3 p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="filme" tamanho={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">Seu {nomeMes(t.ciclo.mes - 1)} em resumo</span>
              <span className="block text-[13px] text-b2-suave">Veja e poste nos stories</span>
            </span>
            <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
          </Link>
        )}

        {/* ── Missões e nível ── */}
        <CartaoMissoes missoes={t.missoes} />
        <CartaoNivel n={t.nivel} />
        <CartaoMedalhas medalhas={t.medalhas} titulo="Suas medalhas" />

        {/* ── De onde vem o faturamento ── */}
        {partes && (
          <CartaoPartes href={`${raiz}/faturamento`} rotulo={`Seu ${nomeDoMes(partes.mes)}`} partes={partes.partes} comExtras={partes.extras} />
        )}

        {/* ── Sonho ── */}
        <CartaoSonhoBarbeiro x={x} raiz={raiz} />

        {/* ── Prêmio ── */}
        {t.premio && (t.premio.jaGarantido > 0 || t.premio.proximo) && (
          <section className="b2-cartao p-4" aria-labelledby="t-premio">
            <h2 id="t-premio" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="presente" tamanho={18} className="text-b2-ouro-texto" />Seu prêmio</h2>
            {t.premio.jaGarantido > 0 && (
              <p className="mt-2 text-[14px] text-b2-suave">Já garantido: <strong className="b2-num text-[20px] text-b2-texto">{reais(t.premio.jaGarantido)}</strong></p>
            )}
            {t.premio.proximo && (
              <p className="mt-1 text-[14px] text-b2-suave">
                Bata o {t.premio.proximo.faixa} (faltam <span className="b2-num">{reais(t.premio.proximo.falta)}</span>) e o prêmio vai para <strong className="b2-num text-b2-ouro-texto">{reais(t.premio.proximo.valor)}</strong>.
              </p>
            )}
            <p className="mt-2 text-[11px] text-b2-fraco">Prêmios definidos pela barbearia.</p>
          </section>
        )}

        {/* ── Pontos ── */}
        {t.pontos && (
          <section className="b2-cartao p-4" aria-labelledby="t-pontos">
            <div className="flex items-baseline justify-between">
              <h2 id="t-pontos" className="flex items-center gap-2 text-[15px] font-bold"><Icone nome="trofeu" tamanho={18} className="text-b2-ouro-texto" />Campanha de pontos</h2>
              {t.pontos.posicao > 0 && t.rival && <span className="text-[13px] text-b2-suave">{t.pontos.posicao}º de {t.pontos.total}</span>}
            </div>
            <p className="b2-num mt-2 text-[28px] font-extrabold">{t.pontos.meus} <span className="text-[15px] font-semibold text-b2-suave">pts</span></p>
            {t.pontos.minimo > 0 && t.pontos.meus < t.pontos.minimo && (
              <p className="text-[13px] text-b2-suave">Faltam <span className="b2-num">{t.pontos.minimo - t.pontos.meus}</span> pontos para entrar na premiação.</p>
            )}
            {t.pontos.podeLancar && (
              <Link href={`${raiz}/lancar`} className="b2-botao mt-3 w-full"><Icone nome="somar" tamanho={18} />Lançar meus serviços</Link>
            )}
          </section>
        )}

        {/* ── Gráfico e histórico ── */}
        {t.calendario.dias.length > 1 && t.curva.length > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-mes">
            <h2 id="t-mes" className="b2-titulo mb-3 text-[17px] font-bold">Seu mês</h2>
            <GraficoMes
              dias={t.calendario.dias.map((d) => d.iso)}
              curva={t.curva}
              reta={t.reta}
              nomeReta={s.proxima ? NOMES_FAIXA[s.proxima.nome] : s.topo ? NOMES_FAIXA[s.topo.nome] : null}
              titulo={t.rotuloBase === 'comissão' ? 'Sua comissão' : 'Seu faturamento'}
            />
          </section>
        )}

        {t.historico.length > 1 && (
          <section className="b2-cartao p-4">
            <Historico meses={t.historico} titulo="Seus últimos meses" />
          </section>
        )}

        {/* ── A casa ── */}
        {t.casa.situacao.temMeta && (
          <section className="b2-cartao p-4" aria-labelledby="t-casa-b">
            <h2 id="t-casa-b" className="text-[15px] font-bold">Meta da barbearia</h2>
            {t.casa.valor != null && <p className="b2-num mt-1 text-[22px] font-extrabold">{reais(t.casa.valor)}</p>}
            <div className="mt-2 h-2.5 rounded-full bg-b2-sup3">
              <div className="h-full rounded-full b2-enche-x" style={{ width: `${Math.min(100, t.casa.situacao.pctTopo)}%` }} />
            </div>
            <p className="mt-2 text-[13px] text-b2-suave">
              {t.casa.situacao.atingida ? `${t.casa.situacao.atingida} ✓` : 'Nenhuma faixa ainda'}
              {t.casa.situacao.proxima ? ` · ${pct(t.casa.situacao.pctProxima)} do ${t.casa.situacao.proxima}` : ' · bateram tudo!'}
            </p>
          </section>
        )}

        <AtivarAvisos
          alvo="barbeiro"
          codigo={t.barbeiro.codigo}
          itens={[
            'Toda manhã de trabalho: quanto falta e quanto é por dia.',
            'Na hora em que você bate uma faixa.',
            'No início do mês: a sua retrospectiva.',
          ]}
        />

        <p className="pb-2 text-center text-[12px] text-b2-fraco">BarberMeta 2.0 · {t.ciclo.label} · {t.atendimentos} atendimentos no mês</p>
      </div>
    </main>
  )
}

function capitalizar(x: string) {
  return x.charAt(0).toUpperCase() + x.slice(1)
}
