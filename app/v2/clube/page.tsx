import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerClube, assinaturasVendidasNoCiclo } from '@/lib/bm2/fase3'
import { resumoClube, situacaoAssinante, mensagemVolta, telefoneWhats, CLUBE_DIAS_RISCO, CLUBE_DIAS_SUMIDO } from '@/lib/bm2/fase3Regras'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import { cicloAtual } from '@/lib/ciclo'
import { hojeSP } from '@/lib/tarefix/datas'
import ListaClube, { type LinhaClube } from './ListaClube'
import FormAssinante from './FormAssinante'

export default async function ClubeV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/clube')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const admin = createAdminClient()
  const hoje = hojeSP()
  const ciclo = cicloAtual(b.dia_fechamento ?? 1)
  const [lista, vendidas, { data: equipeRaw }] = await Promise.all([
    lerClube(admin, b.id),
    assinaturasVendidasNoCiclo(admin, b.id, ciclo),
    supabase.from('barbeiros').select('id, nome, tipo').eq('barbearia_id', b.id).eq('ativo', true).order('nome'),
  ])
  const equipe = ((equipeRaw ?? []) as { id: string; nome: string; tipo: string | null }[])
  const nomePor = new Map(equipe.map((x) => [x.id, x.nome]))
  const r = resumoClube(lista, hoje)
  const linhas: LinhaClube[] = lista.map((a) => {
    const s = situacaoAssinante(a, hoje)
    const tel = telefoneWhats(a.telefone)
    return {
      id: a.id, nome: a.nome, plano: a.plano, valor: a.valor, situacao: s.situacao, dias: s.dias,
      barbeiro: a.barbeiroId ? primeiroNome(nomePor.get(a.barbeiroId) ?? '') : null,
      whats: tel ? `https://wa.me/${tel}?text=${encodeURIComponent(mensagemVolta(a.nome, b.nome, s.dias))}` : null,
    }
  })
  const totalVendidas = Object.values(vendidas).reduce((s, n) => s + n, 0)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Saúde do clube" subtitulo="Quem está em dia, quem está sumindo e quem saiu" voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao b2-brilho p-5" aria-labelledby="t-clube">
          <h2 id="t-clube" className="text-[13px] font-semibold text-b2-suave">Receita do clube por mês</h2>
          <p className="b2-num mt-1 text-[34px] font-extrabold leading-none">{reais(r.receitaMes)}</p>
          <p className="mt-1 text-[13px] text-b2-suave">{r.ativos} {r.ativos === 1 ? 'assinante ativo' : 'assinantes ativos'}{r.entraramNoMes ? ` · ${r.entraramNoMes} entraram este mês` : ''}{r.canceladosNoMes ? ` · ${r.canceladosNoMes} saíram` : ''}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
              <p className="b2-num text-[22px] font-bold text-b2-bom-texto">{r.emDia}</p>
              <p className="text-[11px] text-b2-suave">em dia</p>
            </div>
            <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
              <p className="b2-num text-[22px] font-bold text-b2-ouro-texto">{r.risco}</p>
              <p className="text-[11px] text-b2-suave">em risco ({CLUBE_DIAS_RISCO}+ dias)</p>
            </div>
            <div className="rounded-xl bg-b2-sup2 px-2 py-2.5">
              <p className="b2-num text-[22px] font-bold text-b2-alerta-texto">{r.sumidos}</p>
              <p className="text-[11px] text-b2-suave">sumidos ({CLUBE_DIAS_SUMIDO}+ dias)</p>
            </div>
          </div>
          {r.receitaEmRisco > 0 && (
            <p className="mt-3 rounded-xl bg-b2-alerta/15 px-3 py-2 text-[13px] text-b2-alerta-texto">
              <strong className="b2-num">{reais(r.receitaEmRisco)}</strong> por mês estão com quem não aparece há {CLUBE_DIAS_RISCO} dias ou mais. Chame no WhatsApp antes que cancelem.
            </p>
          )}
        </section>

        {totalVendidas > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-vendidas">
            <h2 id="t-vendidas" className="text-[15px] font-bold">Assinaturas vendidas pela equipe ({ciclo.label})</h2>
            <p className="mt-0.5 text-[12px] text-b2-suave">Do que os barbeiros lançaram na campanha de pontos.</p>
            <ul className="mt-2 space-y-1">
              {Object.entries(vendidas).sort((a, c) => c[1] - a[1]).map(([id, n]) => (
                <li key={id} className="flex justify-between text-[14px]"><span>{nomePor.get(id) ?? 'Barbeiro'}</span><span className="b2-num font-semibold">{n}</span></li>
              ))}
            </ul>
          </section>
        )}

        <ListaClube linhas={linhas} />

        <section className="b2-cartao p-4" aria-labelledby="t-novo-ass">
          <h2 id="t-novo-ass" className="text-[15px] font-bold">Adicionar assinante</h2>
          <p className="mb-3 mt-0.5 text-[13px] text-b2-suave">Toque em &quot;Veio hoje&quot; quando ele aparecer. Assim o BarberMeta sabe quem está sumindo.</p>
          <FormAssinante hoje={hoje} equipe={equipe.filter((x) => x.tipo !== 'recepcionista').map((x) => ({ id: x.id, nome: x.nome }))} />
        </section>
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Os dados do clube ficam só com você. Os barbeiros não veem esta tela.</p>
      </div>
    </main>
  )
}
