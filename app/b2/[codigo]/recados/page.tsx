import { redirect } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import { carregarRecados, turboLigado } from '@/lib/bm2/ferramentas'
import { exigirBaseBarbeiro } from '../base'
import RecadosV2 from './RecadosV2'

export default async function RecadosBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  // Turbo ligado: o link do barbeiro é só para acompanhar, sem recados.
  if (!base.eu.recepcao && (await turboLigado(db, base.barbearia.id).catch(() => false))) redirect(`/b2/${encodeURIComponent(base.eu.codigo)}`)
  const d = await carregarRecados(db, base)
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Recados" subtitulo="Conversa com o dono e acompanhamento" />
      {d.ativo ? (
        <RecadosV2 codigo={base.eu.codigo} dados={d} cicloLabel={base.ciclo.label} />
      ) : (
        <div className="px-4"><section className="b2-cartao p-5 text-[14px] text-b2-suave">A barbearia não usa o acompanhamento.</section></div>
      )}
    </main>
  )
}
