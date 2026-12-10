import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { carregarRetroMes, carregarRetroAno, cicloAnterior, lerMesParam, nomeMes } from '@/lib/bm2/retrospectiva'
import { textoVariacao, diaCurto } from '@/lib/bm2/textosRetro'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais, primeiroNome, dataCurta } from '@/lib/bm2/formato'
import { hojeBrasil } from '@/lib/ciclo'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import Carrossel, { Slide } from '@/components/bm2/Carrossel'
import { BarrasDias, BarrasMeses, Podio, Mini, BarraMeta, SeloFaixa, COR_FAIXA_TEXTO, mes3 } from '@/components/bm2/PecasRetro'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Uma frase sobre os últimos meses: melhor do período, acima ou abaixo da média. */
function fraseSeisMeses(meses: { mes: number; valor: number; atual: boolean }[]): string {
  const atual = meses.find((m) => m.atual)
  const antes = meses.filter((m) => !m.atual && m.valor > 0)
  if (!atual || antes.length === 0) return ''
  const media = antes.reduce((s, m) => s + m.valor, 0) / antes.length
  if (atual.valor >= Math.max(...antes.map((m) => m.valor))) return `O melhor mês dos últimos ${antes.length + 1}. 🏆`
  const d = Math.round(((atual.valor - media) / media) * 100)
  if (d >= 0) return `${d}% acima da média dos meses anteriores.`
  const melhor = antes.reduce((m, x) => (x.valor > m.valor ? x : m))
  return `${Math.abs(d)}% abaixo da média. O melhor do período foi ${mes3(melhor.mes)}.`
}

export default async function RetrospectivaV2({ searchParams }: { searchParams: { m?: string; ano?: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/retrospectiva')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const diaFech = b.dia_fechamento ?? 1
  const anoParam = Number(searchParams.ano)
  const anoAtual = hojeBrasil().getFullYear()

  if (Number.isInteger(anoParam) && anoParam >= 2020 && anoParam <= anoAtual) {
    const r = await carregarRetroAno(supabase, b, anoParam)
    const vAno = r.anterior?.variacao != null ? textoVariacao(r.anterior.variacao, 'o ano anterior') : null
    const constantes = [...r.ranking].filter((x) => x.faixas > 0).sort((x, y) => y.faixas - x.faixas || y.ouros - x.ouros).slice(0, 6)
    return (
      <main className="b2-entra b2-leitura">
        <Cabecalho titulo={`Retrospectiva ${r.ano}`} subtitulo={b.nome} voltar="/v2/mais" />
        <Seletor ano={r.ano} anoAtual={anoAtual} modo="ano" />
        {!r.temDados ? <Vazio /> : (
          <Carrossel imagem={`/v2/retrospectiva/imagem?ano=${r.ano}`} nomeArquivo={`retrospectiva-${r.ano}.png`} textoCompartilhar={`Nosso ${r.ano} no BarberMeta`}>
            <Slide destaque>
              <p className="text-[14px] font-semibold text-b2-ouro-texto">Retrospectiva {r.ano}</p>
              <h2 className="b2-titulo text-[28px] font-bold leading-tight">O ano da {b.nome}</h2>
              <p className="text-[14px] text-b2-suave">{r.fonte === 'faturamento' ? 'Faturamento da casa no ano' : `Total da equipe no ano (${r.rotuloBase})`}</p>
              <p className="b2-num text-[44px] font-extrabold leading-none">{reais(r.total)}</p>
              {vAno && <p className={`inline-flex items-center gap-1 text-[15px] font-semibold ${vAno.sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}><Icone nome={vAno.sobe ? 'subiu' : 'desceu'} tamanho={16} />{vAno.texto}</p>}
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Mini rotulo="Meses com lançamento" valor={String(r.meses.length)} />
                {r.mediaMes != null && <Mini rotulo="Média por mês" valor={reais(r.mediaMes)} />}
                <Mini rotulo="Metas batidas no ano" valor={String(r.metasNoAno)} sub="somando a equipe" />
                <Mini rotulo="Vezes no Ouro" valor={String(r.ourosNoAno)} />
              </div>
            </Slide>
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Mês a mês</h2>
              {r.melhorMes && <p className="text-[14px] text-b2-suave">O melhor foi {nomeMes(r.melhorMes.mes)}: <strong className="b2-num text-b2-texto">{reais(r.melhorMes.valor)}</strong></p>}
              <BarrasMeses altura="h-52" meses={Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, valor: r.meses.find((x) => x.mes === i + 1)?.valor ?? 0, atual: r.melhorMes?.mes === i + 1 }))} />
              {r.mediaMes != null && <p className="text-[13px] text-b2-suave">Média de {reais(r.mediaMes)} por mês com lançamento.</p>}
            </Slide>
            {r.ranking.length > 0 && (
              <Slide>
                <p className="text-[14px] font-semibold text-b2-ouro-texto">Pódio do ano</p>
                <Podio itens={r.ranking.slice(0, 3).map((x) => ({ id: x.id, nome: x.nome, foto: x.foto, valor: x.total }))} />
                {r.campeao?.melhorMes && <p className="text-[14px] text-b2-suave">{primeiroNome(r.campeao.nome)} teve o melhor mês em {nomeMes(r.campeao.melhorMes.mes)}: <strong className="b2-num text-b2-texto">{reais(r.campeao.melhorMes.valor)}</strong>.</p>}
              </Slide>
            )}
            {constantes.length > 0 && (
              <Slide>
                <h2 className="b2-titulo text-[22px] font-bold">Quem mais bateu meta</h2>
                <p className="text-[14px] text-b2-suave">Meses com pelo menos o Bronze, no ano.</p>
                <ol className="space-y-3">
                  {constantes.map((x, i) => (
                    <li key={x.id} className="flex items-center gap-3">
                      <span className="b2-num w-6 text-center text-b2-fraco">{i + 1}º</span>
                      <Avatar nome={x.nome} foto={x.foto} tamanho={36} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{primeiroNome(x.nome)}</p>
                        <BarraMeta pct={(x.faixas / Math.max(1, x.meses)) * 100} faixa={x.ouros > 0 ? 'ouro' : 'bronze'} />
                      </div>
                      <span className="b2-num text-right text-[13px]"><strong>{x.faixas}</strong> de {x.meses}{x.ouros > 0 ? <span className="block text-[11px] text-b2-ouro-texto">{x.ouros}x Ouro</span> : null}</span>
                    </li>
                  ))}
                </ol>
              </Slide>
            )}
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">A equipe no ano</h2>
              <ol className="space-y-2.5">
                {r.ranking.slice(0, 10).map((x, i) => (
                  <li key={x.id} className="flex items-center gap-3">
                    <span className="b2-num w-6 text-center text-b2-fraco">{i + 1}º</span>
                    <Avatar nome={x.nome} foto={x.foto} tamanho={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{primeiroNome(x.nome)}</p>
                      <p className="text-[11px] text-b2-suave">{x.meses} {x.meses === 1 ? 'mês' : 'meses'}{x.faixas > 0 ? ` · ${x.faixas} ${x.faixas === 1 ? 'meta' : 'metas'}` : ''}</p>
                    </div>
                    <span className="b2-num font-semibold">{reais(x.total)}</span>
                  </li>
                ))}
              </ol>
            </Slide>
          </Carrossel>
        )}
      </main>
    )
  }

  const pedido = lerMesParam(searchParams.m)
  const ref = pedido ?? (() => { const c = cicloAnterior(diaFech); return { mes: c.mesRef, ano: c.anoRef } })()
  const r = await carregarRetroMes(supabase, b, ref.mes, ref.ano)
  const ant = ref.mes === 1 ? { mes: 12, ano: ref.ano - 1 } : { mes: ref.mes - 1, ano: ref.ano }
  const prox = ref.mes === 12 ? { mes: 1, ano: ref.ano + 1 } : { mes: ref.mes + 1, ano: ref.ano }
  const atualRef = cicloAnterior(diaFech)
  const podeProx = prox.ano < atualRef.anoRef || (prox.ano === atualRef.anoRef && prox.mes <= atualRef.mesRef + 1)
  const v = textoVariacao(r.casa.variacao)
  const nFaixa = r.faixas.ouro.length + r.faixas.prata.length + r.faixas.bronze.length
  const recordes = r.ranking.filter((x) => x.recorde)

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo={`Retrospectiva de ${nomeMes(r.mes)}`} subtitulo={`${b.nome} · ${r.label}`} voltar="/v2/mais" />
      <Seletor ano={ref.ano} anoAtual={anoAtual} modo="mes" ant={`${ant.ano}-${ant.mes}`} prox={podeProx ? `${prox.ano}-${prox.mes}` : null} />
      {!r.temDados ? <Vazio /> : (
        <Carrossel imagem={`/v2/retrospectiva/imagem?m=${ref.ano}-${ref.mes}`} nomeArquivo={`retrospectiva-${ref.ano}-${String(ref.mes).padStart(2, '0')}.png`} textoCompartilhar={`Nosso ${nomeMes(r.mes)} no BarberMeta`}>
          <Slide destaque>
            <p className="text-[14px] font-semibold text-b2-ouro-texto">Retrospectiva de {nomeMes(r.mes)}</p>
            <h2 className="b2-titulo text-[28px] font-bold leading-tight">{r.casa.faixa ? `A casa bateu o ${NOMES_FAIXA[r.casa.faixa]}!` : 'O mês da equipe'}</h2>
            <p className="text-[14px] text-b2-suave">{r.casa.fonte === 'faturamento' ? 'Faturamento da casa' : `Total da equipe (${r.rotuloBase})`}</p>
            <p className="b2-num text-[44px] font-extrabold leading-none">{reais(r.casa.valor)}</p>
            {v && <p className={`inline-flex items-center gap-1 text-[15px] font-semibold ${v.sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}><Icone nome={v.sobe ? 'subiu' : 'desceu'} tamanho={16} />{v.texto}</p>}
            <div className="grid grid-cols-2 gap-2 pt-2">
              {r.casa.atendimentos > 0 && <Mini rotulo="Atendimentos" valor={String(r.casa.atendimentos)} />}
              {r.casa.ticket && <Mini rotulo="Ticket médio" valor={reais(r.casa.ticket)} />}
              {r.metas.comMeta > 0 && <Mini rotulo="Bateram meta" valor={`${r.metas.bateram} de ${r.metas.comMeta}`} />}
              {r.mediaPorDia != null && <Mini rotulo="Média por dia (equipe)" valor={reais(r.mediaPorDia)} sub={`${r.diasLancados} dias lançados`} />}
            </div>
          </Slide>

          {r.dias.some((d) => d.valor > 0) && (
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Dia a dia</h2>
              <p className="text-[13px] text-b2-suave">Quanto a equipe somou em cada dia ({r.rotuloBase}).</p>
              <BarrasDias dias={r.dias} />
              <ul className="space-y-3 pt-1">
                {r.melhorDia && <Destaque icone="calendario" titulo="Melhor dia" texto={`${diaCurto(r.melhorDia.iso)} · ${reais(r.melhorDia.valor)}`} />}
                {r.melhorSemana && <Destaque icone="grafico" titulo="Melhor semana" texto={`${dataCurta(r.melhorSemana.inicio)} a ${dataCurta(r.melhorSemana.fim)} · ${reais(r.melhorSemana.valor)}`} />}
                {r.diaForte && <Destaque icone="fogo" titulo="Dia da semana mais forte" texto={`${cap(r.diaForte.nome)} · ${Math.round(r.diaForte.pct * 100)}% do mês`} />}
              </ul>
            </Slide>
          )}

          {r.ranking.length > 0 && (
            <Slide>
              <p className="text-[14px] font-semibold text-b2-ouro-texto">Pódio do mês</p>
              <Podio itens={r.ranking.slice(0, 3).map((x) => ({ id: x.id, nome: x.nome, foto: x.foto, valor: x.valor, faixa: x.faixa }))} />
              {r.campeao && r.melhorDiaPor[r.campeao.id] && (
                <p className="text-[14px] text-b2-suave">O melhor dia de {primeiroNome(r.campeao.nome)} foi {diaCurto(r.melhorDiaPor[r.campeao.id].iso)}: <strong className="b2-num text-b2-texto">{reais(r.melhorDiaPor[r.campeao.id].valor)}</strong>.</p>
              )}
            </Slide>
          )}

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">{nFaixa > 0 ? `${nFaixa} ${nFaixa === 1 ? 'bateu' : 'bateram'} meta` : 'Metas do mês'}</h2>
            {r.metas.comMeta > 0 && (
              <div>
                <BarraMeta pct={(r.metas.bateram / r.metas.comMeta) * 100} faixa={r.faixas.ouro.length ? 'ouro' : r.faixas.prata.length ? 'prata' : r.faixas.bronze.length ? 'bronze' : null} />
                <p className="mt-1 text-[12px] text-b2-suave">{r.metas.bateram} de {r.metas.comMeta} com meta cadastrada</p>
              </div>
            )}
            {(['ouro', 'prata', 'bronze'] as NomeFaixa[]).map((f) => r.faixas[f].length > 0 && (
              <div key={f}>
                <p className={`mb-1.5 text-[14px] font-bold ${COR_FAIXA_TEXTO[f]}`}>{NOMES_FAIXA[f]}</p>
                <div className="flex flex-wrap gap-3">
                  {r.ranking.filter((x) => x.faixa === f).map((x) => (
                    <div key={x.id} className="flex w-16 flex-col items-center gap-1 text-center">
                      <Avatar nome={x.nome} foto={x.foto} tamanho={44} />
                      <span className="w-full truncate text-[12px]">{primeiroNome(x.nome)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {nFaixa === 0 && <p className="text-[15px] text-b2-suave">Ninguém chegou no Bronze neste mês. Bora pro próximo!</p>}
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Destaques</h2>
            <ul className="space-y-3">
              {r.maisEvoluiu && <Destaque icone="subiu" titulo="Quem mais cresceu" texto={`${primeiroNome(r.maisEvoluiu.nome)} · +${Math.round((r.maisEvoluiu.variacao ?? 0) * 100)}% vs o mês anterior`} />}
              {recordes.length > 0 && <Destaque icone="trofeu" titulo={recordes.length === 1 ? 'Recorde pessoal' : 'Recordes pessoais'} texto={recordes.map((x) => primeiroNome(x.nome)).join(', ')} />}
              {r.maisAtendimentos && <Destaque icone="equipe" titulo="Mais atendimentos" texto={`${primeiroNome(r.maisAtendimentos.nome)} · ${r.maisAtendimentos.atendimentos}`} />}
              {r.melhorTicket?.ticket && <Destaque icone="estrela" titulo="Maior ticket médio" texto={`${primeiroNome(r.melhorTicket.nome)} · ${reais(r.melhorTicket.ticket)}`} />}
              {r.melhorDia && <Destaque icone="calendario" titulo="Melhor dia da casa" texto={`${diaCurto(r.melhorDia.iso)} · ${reais(r.melhorDia.valor)}`} />}
            </ul>
          </Slide>

          {r.seisMeses.filter((m) => m.valor > 0).length >= 2 && (
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Últimos 6 meses</h2>
              <p className="text-[13px] text-b2-suave">{r.seisMesesFonte === 'faturamento' ? 'Faturamento da casa' : `Total da equipe (${r.rotuloBase})`} em cada mês.</p>
              <BarrasMeses meses={r.seisMeses} />
              <p className="text-[14px]">{fraseSeisMeses(r.seisMeses)}</p>
            </Slide>
          )}

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Ranking do mês</h2>
            <ol className="space-y-3">
              {r.ranking.slice(0, 10).map((x) => {
                const vx = x.variacao != null ? Math.round(x.variacao * 100) : null
                return (
                  <li key={x.id} className="flex items-center gap-3">
                    <span className="b2-num w-6 text-center text-b2-fraco">{x.posicao}º</span>
                    <Avatar nome={x.nome} foto={x.foto} tamanho={34} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate">
                        <span className="truncate">{primeiroNome(x.nome)}</span>
                        {x.faixa && <SeloFaixa faixa={x.faixa} />}
                        {x.recorde && <span className="text-[11px] font-semibold text-b2-ouro-texto">recorde</span>}
                      </p>
                      {x.pctMeta != null && <div className="mt-1"><BarraMeta pct={x.pctMeta} faixa={x.faixa} /></div>}
                    </div>
                    <span className="min-w-[82px] shrink-0 text-right">
                      <span className="b2-num block font-semibold">{reais(x.valor)}</span>
                      {vx != null && <span className={`b2-num block text-[11px] ${vx >= 0 ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}>{vx >= 0 ? '▲' : '▼'} {Math.abs(vx)}%</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
            <p className="text-[12px] text-b2-fraco">Cada barbeiro tem a retrospectiva dele no link da tela 2.0.</p>
          </Slide>
        </Carrossel>
      )}
    </main>
  )
}

function Seletor({ ano, anoAtual, modo, ant, prox }: { ano: number; anoAtual: number; modo: 'mes' | 'ano'; ant?: string; prox?: string | null }) {
  return (
    <div className="mb-3 flex items-center gap-2 px-4">
      <div className="grid flex-1 grid-cols-2 gap-1 rounded-2xl bg-b2-sup2 p-1 text-center text-[13px] font-semibold">
        <Link href="/v2/retrospectiva" className={`rounded-xl py-2 ${modo === 'mes' ? 'bg-b2-sup text-b2-texto shadow' : 'text-b2-suave'}`}>Mês</Link>
        <Link href={`/v2/retrospectiva?ano=${modo === 'ano' ? ano : anoAtual}`} className={`rounded-xl py-2 ${modo === 'ano' ? 'bg-b2-sup text-b2-texto shadow' : 'text-b2-suave'}`}>Ano</Link>
      </div>
      {modo === 'mes' ? (
        <>
          {ant && <Link href={`/v2/retrospectiva?m=${ant}`} aria-label="Mês anterior" className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2"><Icone nome="voltar" /></Link>}
          {prox ? <Link href={`/v2/retrospectiva?m=${prox}`} aria-label="Próximo mês" className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2"><Icone nome="seta" /></Link> : <span className="h-10 w-10" />}
        </>
      ) : (
        <>
          <Link href={`/v2/retrospectiva?ano=${ano - 1}`} aria-label="Ano anterior" className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2"><Icone nome="voltar" /></Link>
          {ano < anoAtual ? <Link href={`/v2/retrospectiva?ano=${ano + 1}`} aria-label="Próximo ano" className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2"><Icone nome="seta" /></Link> : <span className="h-10 w-10" />}
        </>
      )}
    </div>
  )
}

function Destaque({ icone, titulo, texto }: { icone: NomeIcone; titulo: string; texto: string }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome={icone} tamanho={18} /></span>
      <div>
        <p className="text-[13px] text-b2-suave">{titulo}</p>
        <p className="text-[16px] font-semibold">{texto}</p>
      </div>
    </li>
  )
}

function Vazio() {
  return (
    <div className="px-4">
      <p className="b2-cartao p-5 text-[14px] text-b2-suave">Sem lançamentos neste período. Escolha outro mês.</p>
    </div>
  )
}
