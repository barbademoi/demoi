import Link from 'next/link'
import { redirect } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone from '@/components/bm2/Icone'
import { carregarLancar, turboLigado } from '@/lib/bm2/ferramentas'
import { exigirBaseBarbeiro } from '../base'
import LancarV2 from './LancarV2'

export default async function LancarBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  // Turbo ligado: as vendas viram pontos sozinhas e o relatório confere tudo.
  if (!base.eu.recepcao && (await turboLigado(db, base.barbearia.id).catch(() => false))) redirect(`${raiz}/vendas`)
  const d = await carregarLancar(db, base)

  let aviso: { titulo: string; texto: string } | null = null
  if (!d.pontos) aviso = { titulo: 'Este mês não tem campanha de pontos', texto: 'Quem lança a sua comissão é o dono. Acompanhe o seu mês no Início.' }
  else if (d.bloqueadoDono) aviso = { titulo: 'Nesta campanha quem lança é o dono', texto: 'Seus pontos aparecem na Conferência assim que ele lançar.' }
  else if (!d.campanha) aviso = { titulo: 'A campanha do mês ainda não foi montada', texto: 'Assim que o dono configurar, você lança por aqui.' }

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Lançar meu dia" subtitulo={`${base.barbearia.nome} · ${base.ciclo.label}`} voltar={raiz} />
      {aviso || !d.campanha ? (
        <div className="space-y-3 px-4">
          <section className="b2-cartao p-6 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="relogio" tamanho={24} /></span>
            <h2 className="b2-titulo mt-3 text-[18px] font-bold">{aviso?.titulo}</h2>
            <p className="mt-1 text-[14px] text-b2-suave">{aviso?.texto}</p>
          </section>
          {d.pontos && <Link href={`${raiz}/conferencia`} className="b2-botao-2 w-full">Ver a conferência dos pontos</Link>}
        </div>
      ) : (
        <LancarV2
          codigo={base.eu.codigo}
          servicos={d.campanha.servicos}
          controleHoje={d.controleHoje}
          hojeIso={d.hojeIso}
          dias={d.dias}
          pontosMes={d.pontosMes}
          minPontos={d.campanha.minPontos}
          diasEmAberto={d.diasEmAberto}
          diasMarcados={d.diasMarcados}
          turbo={d.turbo}
        />
      )}
    </main>
  )
}
