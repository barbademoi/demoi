import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { carregarRede } from '@/lib/bm2/fase3'
import { reais, primeiroNome, pct } from '@/lib/bm2/formato'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { ticketDe } from '@/lib/bm2/fase3Regras'

export default async function RedeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/rede')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const unidades = await carregarRede(createAdminClient(), b.id)
  const comPainel = unidades.filter((u) => u.painel)
  const total = comPainel.reduce((s, u) => s + (u.painel?.casa.valor ?? 0), 0)
  const totalAtend = comPainel.reduce((s, u) => s + (u.painel?.casa.atendimentos ?? 0), 0)
  const maior = Math.max(1, ...comPainel.map((u) => u.painel?.casa.valor ?? 0))

  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Rede" subtitulo="Suas unidades lado a lado" voltar="/v2/mais" />
      <div className="space-y-4 px-4">
        {unidades.length <= 1 ? (
          <section className="b2-cartao p-4">
            <p className="font-semibold">Você tem uma unidade</p>
            <p className="mt-1 text-[13px] text-b2-suave">Quando tiver mais de uma barbearia no BarberMeta, esta tela compara as unidades: total do mês, meta, ritmo e o destaque de cada uma.</p>
            <Link href="/unidades" className="b2-botao-2 mt-3 w-full">Ver unidades no painel de sempre</Link>
          </section>
        ) : (
          <>
            <section className="b2-cartao b2-brilho p-5">
              <p className="text-[13px] font-semibold text-b2-suave">Total da rede no mês</p>
              <p className="b2-num mt-1 text-[34px] font-extrabold leading-none">{reais(total)}</p>
              <p className="mt-1 text-[13px] text-b2-suave">{comPainel.length} unidades · {totalAtend} atendimentos</p>
              <ul className="mt-4 space-y-2">
                {comPainel.sort((a, c) => (c.painel?.casa.valor ?? 0) - (a.painel?.casa.valor ?? 0)).map((u) => (
                  <li key={u.id} className="flex items-center gap-3">
                    <span className="w-28 truncate text-[13px]">{u.nome}</span>
                    <span className="h-2.5 flex-1 rounded-full bg-b2-sup3"><span className="block h-full rounded-full bg-b2-ouro-dado" style={{ width: `${((u.painel?.casa.valor ?? 0) / maior) * 100}%` }} /></span>
                    <span className="b2-num w-20 text-right text-[13px] font-semibold">{reais(u.painel?.casa.valor ?? 0)}</span>
                  </li>
                ))}
              </ul>
            </section>
            {unidades.map((u) => {
              const p = u.painel
              if (!p) return <p key={u.id} className="b2-cartao p-4 text-[14px] text-b2-suave">{u.nome}: não deu para ler os números agora.</p>
              const s = p.casa.situacao
              const lider = [...p.equipe].sort((a, c) => c.valor - a.valor)[0]
              const fat = p.equipe.reduce((acc, x) => acc + (x.faturamento ?? 0), 0)
              const atend = p.equipe.reduce((acc, x) => acc + x.atendimentos, 0)
              const ticket = ticketDe(fat, atend)
              const ritmo = p.casa.porDia
              return (
                <section key={u.id} className="b2-cartao p-4" aria-label={u.nome}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-[16px] font-bold">{u.nome}</p>
                    {u.atual && <span className="shrink-0 rounded-full bg-b2-ouro/15 px-2.5 py-1 text-[11px] font-semibold text-b2-ouro-texto">Aberta aqui</span>}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-b2-sup2 px-3 py-2">
                      <p className="text-[11px] text-b2-suave">No mês</p>
                      <p className="b2-num text-[17px] font-bold">{reais(p.casa.valor)}</p>
                    </div>
                    <div className="rounded-xl bg-b2-sup2 px-3 py-2">
                      <p className="text-[11px] text-b2-suave">Meta da casa</p>
                      <p className="b2-num text-[17px] font-bold">{s.temMeta ? pct(s.pctTopo) : '—'}</p>
                    </div>
                    <div className="rounded-xl bg-b2-sup2 px-3 py-2">
                      <p className="text-[11px] text-b2-suave">{s.proxima ? `Por dia p/ ${NOMES_FAIXA[s.proxima.nome]}` : 'Faixas'}</p>
                      <p className="b2-num text-[17px] font-bold">{s.proxima ? reais(ritmo) : s.atingida ? `${NOMES_FAIXA[s.atingida]} ✓` : '—'}</p>
                    </div>
                    <div className="rounded-xl bg-b2-sup2 px-3 py-2">
                      <p className="text-[11px] text-b2-suave">{ticket ? 'Ticket médio' : 'Atendimentos'}</p>
                      <p className="b2-num text-[17px] font-bold">{ticket ? reais(ticket) : p.casa.atendimentos}</p>
                    </div>
                  </div>
                  {lider && lider.valor > 0 && <p className="mt-2 text-[13px] text-b2-suave">Destaque: <strong className="text-b2-texto">{primeiroNome(lider.nome)}</strong> com <span className="b2-num">{reais(lider.valor)}</span></p>}
                </section>
              )
            })}
          </>
        )}
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Cada unidade com o próprio ciclo e as próprias metas. Para trocar de unidade, use o painel de sempre.</p>
      </div>
    </main>
  )
}
