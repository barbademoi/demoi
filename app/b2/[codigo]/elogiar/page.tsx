import Cabecalho from '@/components/bm2/Cabecalho'
import { colegasParaElogio } from '@/lib/bm2/extrasBarbeiro'
import { lerElogios } from '@/lib/bm2/fase3'
import { segundaDaSemana, ELOGIOS_POR_SEMANA } from '@/lib/bm2/fase3Regras'
import { exigirBaseBarbeiro } from '../base'
import ElogiarV2 from './ElogiarV2'

export default async function ElogiarBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const semana = segundaDaSemana(base.hojeIso)
  const [colegas, enviados] = await Promise.all([
    colegasParaElogio(db, base.eu.id),
    lerElogios(db, base.barbearia.id, `${semana}T03:00:00.000Z`, { de: base.eu.id }),
  ])
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Elogiar um colega" subtitulo="Reconhecer quem ajudou faz a equipe andar junto" voltar={raiz} />
      <div className="space-y-4 px-4">
        {colegas.length === 0 ? (
          <p className="b2-cartao p-4 text-[14px] text-b2-suave">Ainda não tem colegas cadastrados na barbearia.</p>
        ) : (
          <ElogiarV2 codigo={base.eu.codigo} colegas={colegas} restantes={Math.max(0, ELOGIOS_POR_SEMANA - enviados.length)} />
        )}
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Até {ELOGIOS_POR_SEMANA} elogios por semana. O colega e o dono veem quem mandou.</p>
      </div>
    </main>
  )
}
