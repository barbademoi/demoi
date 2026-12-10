import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import { carregarPainelDono } from '@/lib/bm2/dono'
import { lerLoja, lerResgates } from '@/lib/bm2/fase3'
import { saldoPontos } from '@/lib/bm2/fase3Regras'
import { dataCurta } from '@/lib/bm2/formato'
import FormPremio from './FormPremio'
import { BotaoTirarPremio, BotoesResgate } from './BotoesLoja'

export default async function LojaV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/loja')
  const p = await carregarPainelDono(supabase, user.id)
  if (!p) redirect('/dashboard?v1=1')
  const admin = createAdminClient()
  const [premios, pendentes, doCiclo] = await Promise.all([
    lerLoja(admin, p.barbearia.id),
    lerResgates(admin, p.barbearia.id, { status: ['pedido'] }),
    lerResgates(admin, p.barbearia.id, { mes: p.ciclo.mes, ano: p.ciclo.ano }),
  ])
  const nomePor = new Map(p.equipe.map((b) => [b.id, b.nome]))
  const saldos = p.equipe.map((b) => ({ id: b.id, nome: b.nome, ...saldoPontos(b.pontos, doCiclo.filter((r) => r.barbeiroId === b.id)), pontos: b.pontos }))
    .sort((a, b) => b.saldo - a.saldo)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Loja de prêmios" subtitulo="A equipe troca os pontos da campanha por prêmios" voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        {!p.campanha && (
          <section className="b2-cartao p-4">
            <p className="font-semibold">A campanha de pontos não está ligada neste mês</p>
            <p className="mt-1 text-[13px] text-b2-suave">A loja usa os pontos da campanha. Ligue a campanha para a equipe começar a juntar pontos.</p>
            <Link href="/dashboard?v1=1" className="b2-botao-2 mt-3 w-full">Ligar no painel (Configurar metas)</Link>
          </section>
        )}

        {pendentes.length > 0 && (
          <section className="b2-cartao b2-brilho p-4" aria-labelledby="t-pend">
            <h2 id="t-pend" className="text-[15px] font-bold">Pedidos para entregar ({pendentes.length})</h2>
            <ul className="mt-2 divide-y divide-b2-borda">
              {pendentes.map((r) => (
                <li key={r.id} className="py-3">
                  <p className="font-semibold">{nomePor.get(r.barbeiroId) ?? 'Barbeiro'} quer: {r.nome}</p>
                  <p className="text-[12px] text-b2-suave"><span className="b2-num">{r.pontos}</span> pts · pedido em {dataCurta(r.criadoEm.slice(0, 10))}</p>
                  <BotoesResgate id={r.id} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="b2-cartao p-4" aria-labelledby="t-premios">
          <h2 id="t-premios" className="text-[15px] font-bold">Prêmios na loja</h2>
          {premios.length === 0 ? (
            <p className="mt-1 text-[13px] text-b2-suave">Nenhum ainda. Ideias: folga no sábado, escolher o horário da semana, um produto da barbearia, um jantar.</p>
          ) : (
            <ul className="mt-2 divide-y divide-b2-borda">
              {premios.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0 truncate text-[14px]">{x.nome}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="b2-num text-[14px] font-semibold">{x.pontos} pts</span>
                    <BotaoTirarPremio id={x.id} />
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 border-t border-b2-borda pt-4"><FormPremio /></div>
        </section>

        {p.campanha && saldos.length > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-saldos">
            <h2 id="t-saldos" className="text-[15px] font-bold">Saldo de cada um ({p.ciclo.label})</h2>
            <ul className="mt-2 space-y-1.5">
              {saldos.map((s) => (
                <li key={s.id} className="flex items-center justify-between text-[14px]">
                  <span className="truncate">{s.nome}</span>
                  <span className="b2-num shrink-0"><strong>{s.saldo}</strong> <span className="text-b2-suave">de {s.pontos} pts</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Os pontos valem dentro do ciclo. Pedido recusado devolve os pontos.</p>
      </div>
    </main>
  )
}
