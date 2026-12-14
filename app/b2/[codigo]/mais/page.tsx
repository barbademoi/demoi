import Link from 'next/link'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import TrocarTema from '@/components/bm2/TrocarTema'
import AtivarAvisos from '@/components/bm2/AtivarAvisos'
import { carregarMenuBarbeiro } from '@/lib/bm2/ferramentas'
import { exigirBaseBarbeiro } from '../base'

function Linha({ href, icone, rotulo, detalhe }: { href: string; icone: NomeIcone; rotulo: string; detalhe: string }) {
  return (
    <li>
      <Link href={href} className="flex items-center gap-3 px-4 py-3.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome={icone} tamanho={20} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold">{rotulo}</span>
          <span className="block truncate text-[13px] text-b2-suave">{detalhe}</span>
        </span>
        <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
      </Link>
    </li>
  )
}

export default async function MaisBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const menu = await carregarMenuBarbeiro(db, base)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Mais" subtitulo={base.barbearia.nome} />
      <div className="space-y-4 px-4">
        <section className="b2-cartao overflow-hidden">
          <ul className="divide-y divide-b2-borda">
            {menu.vender && <Linha href={`${raiz}/vendas`} icone="foguete" rotulo="Vender" detalhe="Toque a cada extra, produto ou assinatura: vira ponto na hora" />}
            {menu.lancar && <Linha href={`${raiz}/lancar`} icone="somar" rotulo={menu.vender ? 'Lançar pontos de outro dia' : 'Lançar meu dia'} detalhe={menu.vender ? 'Só para corrigir um dia que ficou para trás' : 'Serviços de hoje e dias que ficaram para trás'} />}
            {menu.pontos && <Linha href={`${raiz}/conferencia`} icone="grafico" rotulo="Conferência dos pontos" detalhe="De onde veio cada ponto do mês" />}
            <Linha href={`${raiz}/regras`} icone="missao" rotulo="Regras do mês" detalhe="Suas faixas, pontos, prêmios e combinados" />
            <Linha href={`${raiz}/feedbacks`} icone="estrela" rotulo="Feedbacks dos clientes" detalhe={menu.feedbacks ? `${menu.feedbacks} ${menu.feedbacks === 1 ? 'avaliação' : 'avaliações'}` : 'O que os clientes disseram'} />
            {menu.recados && <Linha href={`${raiz}/recados`} icone="conversa" rotulo="Recados" detalhe={menu.naoVistos ? `${menu.naoVistos} ${menu.naoVistos === 1 ? 'novidade' : 'novidades'} para ver` : 'Conversa com o dono e acompanhamento'} />}
            {menu.brindoleta && <Linha href={`${raiz}/brindoleta`} icone="presente" rotulo="Brindoleta" detalhe="Giros e ofertas resgatadas" />}
            <Linha href={`${raiz}/retrospectiva`} icone="filme" rotulo="Retrospectiva" detalhe="O seu mês passado em números" />
            <Linha href={`${raiz}/sonho`} icone="estrela" rotulo="Meta dos sonhos" detalhe="Um objetivo seu e em quanto tempo chega lá" />
          </ul>
        </section>

        <AtivarAvisos
          alvo="barbeiro"
          codigo={base.eu.codigo}
          itens={[
            'Toda manhã de trabalho: quanto falta e quanto é por dia.',
            'Na hora em que você bate uma faixa.',
            'No início do mês: a sua retrospectiva.',
          ]}
        />

        <section className="b2-cartao p-4">
          <h2 className="mb-3 text-[15px] font-semibold">Aparência</h2>
          <TrocarTema />
        </section>

        <Link href={`/b/${encodeURIComponent(base.eu.codigo)}`} className="b2-botao-2 w-full">Abrir a versão de sempre</Link>
        <p className="pb-2 text-center text-[12px] text-b2-fraco">BarberMeta 2.0 · {base.ciclo.label}</p>
      </div>
    </main>
  )
}
