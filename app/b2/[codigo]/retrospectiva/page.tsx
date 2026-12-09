import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarRetroDoBarbeiro } from '@/lib/bm2/retroBarbeiro'
import { lerMesParam, nomeMes, melhorSemanaDe, diaForteDe } from '@/lib/bm2/retrospectiva'
import { NOMES_NIVEL } from '@/lib/bm2/conquistas'
import { BarrasDias, BarrasMeses, BarraMeta, Mini, Podio, mes3 } from '@/components/bm2/PecasRetro'
import { textoVariacao, diaCurto } from '@/lib/bm2/textosRetro'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, primeiroNome, dataCurta } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import Carrossel, { Slide } from '@/components/bm2/Carrossel'

export default async function RetroBarbeiro({ params, searchParams }: { params: { codigo: string }; searchParams: { m?: string } }) {
  const pedido = lerMesParam(searchParams.m)
  const r = await carregarRetroDoBarbeiro(createAdminClient(), params.codigo, pedido)
  if (r.tipo === 'nao_existe') notFound()
  if (r.tipo === 'sem_bm2') redirect(`/b/${encodeURIComponent(r.codigo)}`)

  const { retro, linha, barbeiro } = r
  const nome = primeiroNome(barbeiro.nome)
  const voltar = `/b2/${encodeURIComponent(params.codigo)}`
  const ant = r.ref.mes === 1 ? `${r.ref.ano - 1}-12` : `${r.ref.ano}-${r.ref.mes - 1}`
  const v = linha ? textoVariacao(linha.variacao) : null
  const md = linha ? retro.melhorDiaPor[linha.id] : null
  const meusDias = linha ? retro.dias.map((d, i) => ({ iso: d.iso, valor: retro.diasPor[linha.id]?.[i] ?? 0 })) : []
  const semana = melhorSemanaDe(meusDias)
  const forte = diaForteDe(meusDias)
  const diasComValor = meusDias.filter((d) => d.valor > 0).length
  const meusMeses = linha ? (retro.historicoPor[linha.id] ?? []).map((m, i, arr) => ({ ...m, atual: i === arr.length - 1 })) : []

  return (
    <main className="b2-entra">
      <header className="flex items-center gap-3 px-4 pb-3 pt-[max(16px,env(safe-area-inset-top))]">
        <Link href={voltar} aria-label="Voltar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-sup2 ring-1 ring-b2-borda"><Icone nome="voltar" /></Link>
        <div className="min-w-0 flex-1">
          <h1 className="b2-titulo truncate text-[20px] font-bold leading-tight">Meu {nomeMes(retro.mes)}</h1>
          <p className="truncate text-[13px] text-b2-suave">{r.barbearia.nome} · {retro.label}</p>
        </div>
        <Link href={`${voltar}/retrospectiva?m=${ant}`} aria-label="Mês anterior" className="grid h-10 w-10 place-items-center rounded-full bg-b2-sup2"><Icone nome="calendario" tamanho={18} /></Link>
      </header>

      {!linha ? (
        <div className="px-4"><p className="b2-cartao p-5 text-[14px] text-b2-suave">Sem lançamentos seus neste mês.</p></div>
      ) : (
        <Carrossel
          imagem={`${voltar}/retrospectiva/imagem?m=${r.ref.ano}-${r.ref.mes}`}
          nomeArquivo={`meu-${nomeMes(retro.mes)}.png`}
          textoCompartilhar={`Meu ${nomeMes(retro.mes)} na ${r.barbearia.nome}`}
        >
          <Slide destaque>
            <div className="flex items-center gap-3">
              <Avatar nome={barbeiro.nome} foto={barbeiro.foto} tamanho={56} />
              <p className="b2-titulo text-[24px] font-bold leading-tight">{linha.faixa ? `Bateu o ${NOMES_FAIXA[linha.faixa]}, ${nome}!` : `Seu ${nomeMes(retro.mes)}, ${nome}`}</p>
            </div>
            <p className="text-[14px] text-b2-suave">{retro.rotuloBase === 'faturamento' ? 'Seu faturamento no mês' : 'Sua comissão no mês'}</p>
            <p className="b2-num text-[44px] font-extrabold leading-none">{reais(linha.valor)}</p>
            {v && <p className={`inline-flex items-center gap-1 text-[15px] font-semibold ${v.sobe ? 'text-b2-bom-texto' : 'text-b2-alerta-texto'}`}><Icone nome={v.sobe ? 'subiu' : 'desceu'} tamanho={16} />{v.texto}</p>}
            {linha.pctMeta != null && (
              <div>
                <BarraMeta pct={linha.pctMeta} faixa={linha.faixa} />
                <p className="mt-1 text-[12px] text-b2-suave">{Math.round(linha.pctMeta)}% da faixa mais alta</p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {r.mostrarPosicao && <Mini rotulo="Posição na equipe" valor={`${linha.posicao}º de ${retro.ranking.length}`} />}
              {linha.atendimentos > 0 && <Mini rotulo="Atendimentos" valor={String(linha.atendimentos)} />}
              {linha.ticket && <Mini rotulo="Ticket médio" valor={reais(linha.ticket)} />}
              {md && <Mini rotulo="Melhor dia" valor={diaCurto(md.iso)} sub={reais(md.valor)} />}
            </div>
          </Slide>

          {meusDias.some((d) => d.valor > 0) && (
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Seu dia a dia</h2>
              <p className="text-[13px] text-b2-suave">Quanto entrou em cada dia ({retro.rotuloBase}).</p>
              <BarrasDias dias={meusDias} />
              <ul className="space-y-3 pt-1">
                {md && <Item icone="calendario" titulo="Melhor dia" texto={`${diaCurto(md.iso)} · ${reais(md.valor)}`} />}
                {semana && <Item icone="grafico" titulo="Melhor semana" texto={`${dataCurta(semana.inicio)} a ${dataCurta(semana.fim)} · ${reais(semana.valor)}`} />}
                {forte && <Item icone="fogo" titulo="Seu dia mais forte" texto={`${cap(forte.nome)} · ${Math.round(forte.pct * 100)}% do mês`} />}
                {diasComValor > 0 && <Item icone="relogio" titulo="Dias com lançamento" texto={`${diasComValor} ${diasComValor === 1 ? 'dia' : 'dias'}`} />}
              </ul>
            </Slide>
          )}

          {meusMeses.filter((m) => m.valor > 0).length >= 2 && (
            <Slide>
              <h2 className="b2-titulo text-[22px] font-bold">Seus últimos meses</h2>
              <BarrasMeses meses={meusMeses} />
              <p className="text-[15px]">{linha.recorde ? 'Seu melhor mês até aqui. Recorde pessoal! 🏆' : fraseMeses(meusMeses)}</p>
            </Slide>
          )}

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Nível e medalhas</h2>
            <div className="flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="nivel" tamanho={24} /></span>
              <div>
                <p className="b2-titulo text-[22px] font-bold leading-tight">{NOMES_NIVEL[r.nivel.nivel]}</p>
                {r.nivel.proximo && <p className="text-[13px] text-b2-suave">{r.nivel.proximo}</p>}
              </div>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {r.medalhas.map((m) => (
                <li key={m.id} className={`flex flex-col items-center rounded-xl px-1 py-3 text-center ${m.ganhou ? 'bg-b2-ouro/10' : 'bg-b2-sup2'}`}>
                  <span className={`mb-1.5 grid h-10 w-10 place-items-center rounded-full ${m.ganhou ? 'bg-b2-ouro text-b2-sobre-ouro' : 'bg-b2-sup3 text-b2-fraco'}`}><Icone nome={m.icone} tamanho={18} /></span>
                  <p className={`text-[12px] font-semibold leading-tight ${m.ganhou ? '' : 'text-b2-suave'}`}>{m.titulo}</p>
                  <p className="mt-0.5 text-[11px] leading-tight text-b2-fraco">{m.detalhe}</p>
                </li>
              ))}
            </ul>
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">A equipe</h2>
            {r.visibilidade === 'proprio' ? (
              <p className="text-[15px] text-b2-suave">Cada mês é uma chance nova. O próximo começa agora.</p>
            ) : (
              <>
                {retro.ranking.length > 1 && <Podio itens={retro.ranking.slice(0, 3).map((x) => ({ id: x.id, nome: x.nome, foto: x.foto, valor: x.valor, faixa: x.faixa }))} semValores={r.visibilidade !== 'completo'} />}
                <p className="text-[15px] text-b2-suave">
                  {retro.casa.faixa ? `A casa bateu o ${NOMES_FAIXA[retro.casa.faixa]}.` : 'A casa não chegou no Bronze desta vez.'}
                  {' '}{retro.metas.bateram} da equipe {retro.metas.bateram === 1 ? 'bateu' : 'bateram'} meta.
                </p>
                {retro.maisEvoluiu && <p className="text-[15px]">Quem mais cresceu: <strong>{primeiroNome(retro.maisEvoluiu.nome)}</strong></p>}
              </>
            )}
            <p className="pt-1 text-[16px] font-semibold text-b2-ouro-texto">Bora pro próximo mês!</p>
          </Slide>
        </Carrossel>
      )}
    </main>
  )
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

function fraseMeses(meses: { mes: number; valor: number; atual: boolean }[]): string {
  const atual = meses.find((m) => m.atual)
  const antes = meses.filter((m) => !m.atual && m.valor > 0)
  if (!atual || antes.length === 0) return ''
  const melhor = antes.reduce((m, x) => (x.valor > m.valor ? x : m))
  if (atual.valor >= melhor.valor) return 'Seu melhor mês do período! 🏆'
  const media = antes.reduce((t, m) => t + m.valor, 0) / antes.length
  const d = Math.round(((atual.valor - media) / media) * 100)
  return d >= 0 ? `${d}% acima da sua média. Seu melhor foi ${mes3(melhor.mes)}.` : `Seu melhor foi ${mes3(melhor.mes)}: ${reais(melhor.valor)}. Dá para chegar lá de novo.`
}

function Item({ icone, titulo, texto }: { icone: NomeIcone; titulo: string; texto: string }) {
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
