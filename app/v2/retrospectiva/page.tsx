import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { carregarRetroMes, carregarRetroAno, cicloAnterior, lerMesParam, nomeMes } from '@/lib/bm2/retrospectiva'
import { textoVariacao, diaCurto } from '@/lib/bm2/textosRetro'
import { NOMES_FAIXA, type NomeFaixa } from '@/lib/bm2/numeros'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import { hojeBrasil } from '@/lib/ciclo'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import Carrossel, { Slide } from '@/components/bm2/Carrossel'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const COR: Record<NomeFaixa, string> = { ouro: 'text-[rgb(var(--b2-ouro-faixa))]', prata: 'text-[rgb(var(--b2-prata))]', bronze: 'text-[rgb(var(--b2-bronze))]' }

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
    const maxMes = Math.max(1, ...r.meses.map((m) => m.valor))
    return (
      <main className="b2-entra">
        <Cabecalho titulo={`Retrospectiva ${r.ano}`} subtitulo={b.nome} voltar="/v2/mais" />
        <Seletor ano={r.ano} anoAtual={anoAtual} modo="ano" />
        {!r.temDados ? <Vazio /> : (
          <Carrossel imagem={`/v2/retrospectiva/imagem?ano=${r.ano}`} nomeArquivo={`retrospectiva-${r.ano}.png`} textoCompartilhar={`Nosso ${r.ano} no BarberMeta`}>
            <Slide destaque>
              <p className="text-[14px] font-semibold text-b2-ouro-texto">Retrospectiva {r.ano}</p>
              <h2 className="b2-titulo text-[28px] font-bold leading-tight">O ano da {b.nome}</h2>
              <p className="text-[14px] text-b2-suave">{r.fonte === 'faturamento' ? 'Faturamento da casa no ano' : `Total da equipe no ano (${r.rotuloBase})`}</p>
              <p className="b2-num text-[44px] font-extrabold leading-none">{reais(r.total)}</p>
              <p className="text-[14px] text-b2-suave">{r.meses.length} {r.meses.length === 1 ? 'mês' : 'meses'} com lançamento</p>
            </Slide>
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Mês a mês</h2>
              {r.melhorMes && <p className="text-[14px] text-b2-suave">O melhor foi {nomeMes(r.melhorMes.mes)}: <strong className="b2-num text-b2-texto">{reais(r.melhorMes.valor)}</strong></p>}
              <div className="flex h-48 items-end gap-1.5" role="img" aria-label="Valor de cada mês do ano">
                {Array.from({ length: 12 }, (_, i) => {
                  const m = r.meses.find((x) => x.mes === i + 1)
                  const h = m ? Math.max(4, (m.valor / maxMes) * 100) : 0
                  const melhor = r.melhorMes?.mes === i + 1
                  return (
                    <div key={i} className="flex flex-1 flex-col items-center gap-1">
                      <div className={`w-full rounded-t-[4px] ${melhor ? 'bg-b2-ouro' : 'bg-b2-ouro-dado/70'}`} style={{ height: `${h}%` }} title={m ? `${cap(nomeMes(i + 1))}: ${reais(m.valor)}` : undefined} />
                      <span className="text-[10px] text-b2-fraco">{nomeMes(i + 1).slice(0, 1).toUpperCase()}</span>
                    </div>
                  )
                })}
              </div>
            </Slide>
            {r.campeao && (
              <Slide>
                <p className="text-[14px] font-semibold text-b2-ouro-texto">Campeão do ano</p>
                <div className="flex items-center gap-4">
                  <Avatar nome={r.campeao.nome} foto={r.campeao.foto} tamanho={72} />
                  <div>
                    <p className="b2-titulo text-[26px] font-bold">{r.campeao.nome}</p>
                    <p className="b2-num text-[18px]">{reais(r.campeao.total)}</p>
                  </div>
                </div>
                {r.maisFaixas && <p className="text-[15px] text-b2-suave">Quem mais bateu meta: <strong className="text-b2-texto">{primeiroNome(r.maisFaixas.nome)}</strong>, {r.maisFaixas.faixas} {r.maisFaixas.faixas === 1 ? 'vez' : 'vezes'}{r.maisFaixas.ouros > 0 ? ` (${r.maisFaixas.ouros} no Ouro)` : ''}.</p>}
              </Slide>
            )}
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">A equipe no ano</h2>
              <ol className="space-y-2">
                {r.ranking.slice(0, 8).map((x, i) => (
                  <li key={x.id} className="flex items-center gap-3">
                    <span className="b2-num w-6 text-center text-b2-fraco">{i + 1}º</span>
                    <Avatar nome={x.nome} foto={x.foto} tamanho={32} />
                    <span className="flex-1 truncate">{primeiroNome(x.nome)}</span>
                    <span className="text-[12px] text-b2-suave">{x.faixas > 0 ? `${x.faixas} metas` : ''}</span>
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

  return (
    <main className="b2-entra">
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
            </div>
          </Slide>

          {r.campeao && (
            <Slide>
              <p className="text-[14px] font-semibold text-b2-ouro-texto">Campeão do mês</p>
              <div className="flex items-center gap-4">
                <Avatar nome={r.campeao.nome} foto={r.campeao.foto} tamanho={80} />
                <div>
                  <p className="b2-titulo text-[26px] font-bold leading-tight">{r.campeao.nome}</p>
                  <p className="b2-num text-[20px]">{reais(r.campeao.valor)}</p>
                  {r.campeao.faixa && <p className={`text-[14px] font-semibold ${COR[r.campeao.faixa]}`}>{NOMES_FAIXA[r.campeao.faixa]}</p>}
                </div>
              </div>
            </Slide>
          )}

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">{nFaixa > 0 ? `${nFaixa} ${nFaixa === 1 ? 'bateu' : 'bateram'} meta` : 'Metas do mês'}</h2>
            {(['ouro', 'prata', 'bronze'] as NomeFaixa[]).map((f) => r.faixas[f].length > 0 && (
              <div key={f}>
                <p className={`text-[14px] font-bold ${COR[f]}`}>{NOMES_FAIXA[f]}</p>
                <p className="text-[16px]">{r.faixas[f].map(primeiroNome).join(', ')}</p>
              </div>
            ))}
            {nFaixa === 0 && <p className="text-[15px] text-b2-suave">Ninguém chegou no Bronze neste mês. Bora pro próximo!</p>}
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Destaques</h2>
            <ul className="space-y-3">
              {r.maisEvoluiu && <Destaque icone="subiu" titulo="Quem mais cresceu" texto={`${primeiroNome(r.maisEvoluiu.nome)} · +${Math.round((r.maisEvoluiu.variacao ?? 0) * 100)}% vs o mês anterior`} />}
              {r.maisAtendimentos && <Destaque icone="equipe" titulo="Mais atendimentos" texto={`${primeiroNome(r.maisAtendimentos.nome)} · ${r.maisAtendimentos.atendimentos}`} />}
              {r.melhorTicket?.ticket && <Destaque icone="estrela" titulo="Maior ticket médio" texto={`${primeiroNome(r.melhorTicket.nome)} · ${reais(r.melhorTicket.ticket)}`} />}
              {r.melhorDia && <Destaque icone="calendario" titulo="Melhor dia da casa" texto={`${diaCurto(r.melhorDia.iso)} · ${reais(r.melhorDia.valor)}`} />}
            </ul>
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Ranking do mês</h2>
            <ol className="space-y-2">
              {r.ranking.slice(0, 8).map((x) => (
                <li key={x.id} className="flex items-center gap-3">
                  <span className="b2-num w-6 text-center text-b2-fraco">{x.posicao}º</span>
                  <Avatar nome={x.nome} foto={x.foto} tamanho={32} />
                  <span className="flex-1 truncate">{primeiroNome(x.nome)}{x.faixa ? <span className={`ml-1.5 text-[12px] font-semibold ${COR[x.faixa]}`}>{NOMES_FAIXA[x.faixa]}</span> : null}</span>
                  <span className="b2-num font-semibold">{reais(x.valor)}</span>
                </li>
              ))}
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

function Mini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-xl bg-b2-sup2 px-3 py-2.5">
      <p className="text-[12px] text-b2-suave">{rotulo}</p>
      <p className="b2-num text-[18px] font-bold">{valor}</p>
    </div>
  )
}

function Destaque({ icone, titulo, texto }: { icone: 'subiu' | 'equipe' | 'estrela' | 'calendario'; titulo: string; texto: string }) {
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
