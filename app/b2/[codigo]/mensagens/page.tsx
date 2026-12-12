import Cabecalho from '@/components/bm2/Cabecalho'
import CartaoMensagem from '@/components/bm2/CartaoMensagem'
import { lerFeed, marcarLidas } from '@/lib/bm2/gerenteServidor'
import { exigirBaseBarbeiro } from '../base'

export const dynamic = 'force-dynamic'

/** As mensagens do gerente para o barbeiro: números de ontem, missão do dia, placar e plano. */
export default async function MensagensBarbeiroV2({ params }: { params: { codigo: string } }) {
  const { db, base } = await exigirBaseBarbeiro(params.codigo)
  const feed = await lerFeed(db, base.barbearia.id, base.eu.id, 30, 40)
  const novas = new Set(feed.filter((m) => !m.lida_em).map((m) => m.id))
  if (novas.size > 0) await marcarLidas(db, base.barbearia.id, base.eu.id)
  const lista = [...feed].reverse() // a mais nova em cima
  return (
    <main className="b2-entra">
      <Cabecalho titulo="Mensagens" subtitulo="Do seu gerente, todo dia de manhã" voltar={`/b2/${encodeURIComponent(base.eu.codigo)}`} />
      <div className="space-y-3 px-4 pb-6">
        {lista.length === 0 ? (
          <section className="b2-cartao p-5 text-[14px] leading-snug text-b2-suave">
            Todo dia de trabalho, de manhã, chegam aqui os seus números de ontem, quanto falta para a próxima faixa e a missão do dia. Na segunda, o placar da semana.
          </section>
        ) : (
          lista.map((m) => (
            <CartaoMensagem
              key={m.id}
              nova={novas.has(m.id)}
              m={{ ...m, blocos: Array.isArray(m.blocos) ? m.blocos : [], acoes: Array.isArray(m.acoes) ? m.acoes : [] }}
            />
          ))
        )}
      </div>
    </main>
  )
}
