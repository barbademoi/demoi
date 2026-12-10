import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import Icone from '@/components/bm2/Icone'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { carregarPlacarApps } from '@/lib/bm2/fase3'
import { reais } from '@/lib/bm2/formato'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import EscolherColaborador from './EscolherColaborador'

export default async function PlacarV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/placar')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const placar = await carregarPlacarApps(createAdminClient(), p)
  const temApps = !!placar.empresa && (placar.empresa.temTarefix || placar.empresa.temExtrafix)

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Placar dos 3 apps" subtitulo="Meta, tarefas e vendas de cada barbeiro, num lugar só" voltar="/v2/mais" />
      <div className="space-y-4 px-4">
        {!temApps && (
          <section className="b2-cartao p-4">
            <p className="font-semibold">Você ainda não usa o Tarefix ou o Extrafix nesta conta</p>
            <p className="mt-1 text-[13px] text-b2-suave">Com eles, o placar junta as tarefas feitas e as vendas de serviços e produtos de cada barbeiro. Por enquanto aparece só a meta.</p>
            <Link href="/dashboard/tarefix" className="b2-botao-2 mt-3 w-full">Conhecer o Tarefix e o Extrafix</Link>
          </section>
        )}

        <ol className="space-y-3">
          {placar.linhas.map((l, i) => (
            <li key={l.barbeiroId} className="b2-cartao p-4">
              <div className="flex items-center gap-3">
                <span className="b2-num w-6 text-[15px] font-bold text-b2-suave">{i + 1}º</span>
                <Avatar nome={l.nome} foto={l.foto} tamanho={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{l.nome}</p>
                  {temApps && (
                    <EscolherColaborador barbeiroId={l.barbeiroId} atual={l.colaborador?.id ?? null} automatico={l.colaborador?.automatico ?? true} colaboradores={placar.colaboradores} />
                  )}
                </div>
                {l.nota != null && (
                  <span className="text-right">
                    <span className="b2-num block text-[24px] font-extrabold leading-none">{l.nota}</span>
                    <span className="block text-[10px] text-b2-suave">nota</span>
                  </span>
                )}
              </div>
              <div className={`mt-3 grid gap-2 ${temApps ? 'grid-cols-3' : 'grid-cols-1'}`}>
                <div className="rounded-xl bg-b2-sup2 px-2.5 py-2">
                  <p className="flex items-center gap-1 text-[11px] text-b2-suave"><Icone nome="metas" tamanho={12} />Meta</p>
                  <p className="b2-num text-[16px] font-bold">{l.meta.pct}%</p>
                  <p className="truncate text-[11px] text-b2-fraco">{l.meta.faixa ? NOMES_FAIXA[l.meta.faixa as keyof typeof NOMES_FAIXA] : reais(l.meta.valor)}</p>
                </div>
                {temApps && (
                  <div className="rounded-xl bg-b2-sup2 px-2.5 py-2">
                    <p className="flex items-center gap-1 text-[11px] text-b2-suave"><Icone nome="ok" tamanho={12} />Tarefas</p>
                    {l.tarefas ? (
                      <>
                        <p className="b2-num text-[16px] font-bold">{l.tarefas.pct}%</p>
                        <p className="b2-num text-[11px] text-b2-fraco">{l.tarefas.feitas} de {l.tarefas.total}</p>
                      </>
                    ) : <p className="text-[12px] text-b2-fraco">{placar.empresa?.temTarefix ? (l.colaborador ? 'sem tarefas' : 'não ligado') : 'sem Tarefix'}</p>}
                  </div>
                )}
                {temApps && (
                  <div className="rounded-xl bg-b2-sup2 px-2.5 py-2">
                    <p className="flex items-center gap-1 text-[11px] text-b2-suave"><Icone nome="presente" tamanho={12} />Vendas</p>
                    {l.vendas ? (
                      <>
                        <p className="b2-num text-[16px] font-bold">{l.vendas.quantidade}</p>
                        <p className="b2-num truncate text-[11px] text-b2-fraco">{reais(l.vendas.valor)}{l.vendas.produtos ? ` · ${l.vendas.produtos} prod.` : ''}</p>
                      </>
                    ) : <p className="text-[12px] text-b2-fraco">{placar.empresa?.temExtrafix ? (l.colaborador ? '—' : 'não ligado') : 'sem Extrafix'}</p>}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
        <p className="pb-2 text-center text-[12px] leading-snug text-b2-fraco">
          A nota é a média do que existe para cada um: % da meta, % das tarefas do mês e vendas contra a meta do plano de vendas. Vendas em valor cheio; o BarberMeta não calcula comissão.
        </p>
      </div>
    </main>
  )
}
