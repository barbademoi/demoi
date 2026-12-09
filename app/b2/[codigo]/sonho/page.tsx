import Cabecalho from '@/components/bm2/Cabecalho'
import { lerSonho } from '@/lib/bm2/fase3'
import { exigirBaseBarbeiro } from '../base'
import SonhoV2 from './SonhoV2'

export default async function SonhoBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const sonho = await lerSonho(db, base.eu.id)
  const raiz = `/b2/${encodeURIComponent(base.eu.codigo)}`
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Meta dos sonhos" subtitulo="Um objetivo seu, fora da barbearia" voltar={raiz} />
      <div className="space-y-4 px-4">
        <SonhoV2 codigo={base.eu.codigo} sonho={sonho} />
        <p className="pb-2 text-center text-[12px] leading-snug text-b2-fraco">
          A conta usa só o que você digita aqui (quanto custa, quanto já guardou e quanto guarda por mês). O BarberMeta não calcula comissão nem salário.
        </p>
      </div>
    </main>
  )
}
