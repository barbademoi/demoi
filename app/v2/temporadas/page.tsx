import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerTemporadas, rankingDaTemporada } from '@/lib/bm2/fase3'
import { reais, dataCurta } from '@/lib/bm2/formato'
import { hojeSP } from '@/lib/tarefix/datas'
import { valorBase } from '@/lib/modoMeta'
import FormTemporada from './FormTemporada'
import AcoesTemporada from './AcoesTemporada'

export default async function TemporadasV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/temporadas')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const admin = createAdminClient()
  const hoje = hojeSP()
  const [lista, { data: equipeRaw }] = await Promise.all([
    lerTemporadas(admin, b.id, 12),
    supabase.from('barbeiros').select('id, nome, foto_url, tipo').eq('barbearia_id', b.id).eq('ativo', true),
  ])
  const pessoas = ((equipeRaw ?? []) as { id: string; nome: string; foto_url: string | null; tipo: string | null }[])
    .filter((x) => x.tipo !== 'recepcionista')
    .map((x) => ({ id: x.id, nome: x.nome, foto: x.foto_url }))
  const comRanking = await Promise.all(lista.slice(0, 6).map((t) => rankingDaTemporada(admin, b.id, t, pessoas, hoje)))
  const rotulo = valorBase(b.modo_meta, b.base_meta) === 'faturamento' ? 'faturamento' : 'comissão'
  const temAtiva = lista.some((t) => t.fim >= hoje)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Temporadas" subtitulo="Desafios curtos com prêmio para a equipe" voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        {comRanking.map(({ temporada: t, estado, ranking }) => (
          <section key={t.id} className={`b2-cartao p-4 ${estado.fase === 'rolando' ? 'b2-brilho' : ''}`} aria-label={t.nome}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[17px] font-bold">{t.nome}</p>
                <p className="text-[13px] text-b2-suave">{dataCurta(t.inicio)} a {dataCurta(t.fim)} · {t.metrica === 'evolucao' ? 'quem mais cresce' : `quem soma mais ${rotulo}`}</p>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${estado.fase === 'rolando' ? 'bg-b2-ouro text-b2-sobre-ouro' : 'bg-b2-sup3'}`}>
                {estado.fase === 'antes' ? 'Vai começar' : estado.fase === 'rolando' ? (estado.diasRestantes === 0 ? 'Último dia' : `Faltam ${estado.diasRestantes} dias`) : 'Acabou'}
              </span>
            </div>
            {t.premio && <p className="mt-1 text-[14px]">Prêmio: <strong>{t.premio}</strong></p>}
            {estado.fase !== 'antes' && (
              <ol className="mt-3 space-y-1.5">
                {ranking.map((l) => (
                  <li key={l.id} className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${l.posicao === 1 && estado.fase === 'acabou' ? 'bg-b2-ouro/10' : ''}`}>
                    <span className="b2-num w-6 text-[14px] text-b2-suave">{l.posicao}º</span>
                    <Avatar nome={l.nome} foto={l.foto} tamanho={28} />
                    <span className="min-w-0 flex-1 truncate text-[14px]">{l.nome}{l.posicao === 1 && estado.fase === 'acabou' ? ' 🏆' : ''}</span>
                    <span className="text-right">
                      <span className="b2-num block text-[14px] font-semibold">{reais(l.valor)}</span>
                      {t.metrica === 'evolucao' && <span className="b2-num block text-[12px] text-b2-suave">{l.evolucao == null ? 'sem base' : `${l.evolucao >= 0 ? '+' : ''}${l.evolucao}%`}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <AcoesTemporada id={t.id} fase={estado.fase} />
          </section>
        ))}

        <section className="b2-cartao p-4" aria-labelledby="t-nova">
          <h2 id="t-nova" className="text-[15px] font-bold">{temAtiva ? 'Programar a próxima temporada' : 'Nova temporada'}</h2>
          <p className="mb-3 mt-0.5 text-[13px] text-b2-suave">A conta usa os lançamentos de cada dia. Os barbeiros veem na tela deles, com as mesmas regras de privacidade do ranking.</p>
          <FormTemporada hoje={hoje} />
        </section>
        <p className="pb-2 text-center text-[12px] text-b2-fraco">O prêmio é definido e pago por você. O BarberMeta não calcula comissão.</p>
      </div>
    </main>
  )
}
