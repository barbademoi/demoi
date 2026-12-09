import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarRetroDoBarbeiro } from '@/lib/bm2/retroBarbeiro'
import { lerMesParam, nomeMes } from '@/lib/bm2/retrospectiva'
import { textoVariacao, diaCurto } from '@/lib/bm2/textosRetro'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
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
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">Seus números</h2>
            <div className="grid grid-cols-2 gap-2">
              {r.mostrarPosicao && <Mini rotulo="Posição na equipe" valor={`${linha.posicao}º de ${retro.ranking.length}`} />}
              {linha.atendimentos > 0 && <Mini rotulo="Atendimentos" valor={String(linha.atendimentos)} />}
              {linha.ticket && <Mini rotulo="Ticket médio" valor={reais(linha.ticket)} />}
              {md && <Mini rotulo="Melhor dia" valor={diaCurto(md.iso)} sub={reais(md.valor)} />}
            </div>
          </Slide>

          <Slide>
            <h2 className="b2-titulo text-[22px] font-bold">A equipe</h2>
            <p className="text-[15px] text-b2-suave">
              {retro.casa.faixa ? `A casa bateu o ${NOMES_FAIXA[retro.casa.faixa]}.` : 'A casa não chegou no Bronze desta vez.'}
              {' '}{retro.faixas.ouro.length + retro.faixas.prata.length + retro.faixas.bronze.length} da equipe bateram meta.
            </p>
            {retro.maisEvoluiu && <p className="text-[15px]">Quem mais cresceu: <strong>{primeiroNome(retro.maisEvoluiu.nome)}</strong></p>}
            <p className="pt-2 text-[16px] font-semibold text-b2-ouro-texto">Bora pro próximo mês!</p>
          </Slide>
        </Carrossel>
      )}
    </main>
  )
}

function Mini({ rotulo, valor, sub }: { rotulo: string; valor: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-b2-sup2 px-3 py-2.5">
      <p className="text-[12px] text-b2-suave">{rotulo}</p>
      <p className="b2-num text-[18px] font-bold">{valor}</p>
      {sub && <p className="b2-num text-[12px] text-b2-suave">{sub}</p>}
    </div>
  )
}
