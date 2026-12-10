import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import Icone from '@/components/bm2/Icone'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerIndicacao, PREMIO_INDICACAO } from '@/lib/bm2/fase3'
import { primeiroNome, dataCurta } from '@/lib/bm2/formato'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import BotaoCriarLink from './BotaoCriarLink'

export default async function IndiqueV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/indique')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const ind = await lerIndicacao(createAdminClient(), b.id, b.nome, false)
  const link = ind ? `${SITE}/l/${ind.codigo}` : null
  const mensagem = link
    ? `Uso o BarberMeta na ${b.nome} para acompanhar a meta de cada barbeiro todo dia. A equipe vê quanto falta e corre atrás. Dá uma olhada: ${link}`
    : ''

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Indique e ganhe" subtitulo="Indique o BarberMeta para outro dono de barbearia" voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao b2-brilho p-5 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-b2-ouro/15 text-b2-ouro-texto"><Icone nome="presente" tamanho={28} /></span>
          <p className="mt-3 text-[20px] font-extrabold">Ganhe {PREMIO_INDICACAO}</p>
          <p className="mt-1 text-[14px] text-b2-suave">para cada dono que comprar o BarberMeta pelo seu link.</p>
        </section>

        {!ind || !link ? (
          <section className="b2-cartao p-4">
            <p className="text-[14px] text-b2-suave">Crie o seu link. Quem clicar e comprar em até 30 dias conta como indicação sua.</p>
            <BotaoCriarLink />
          </section>
        ) : (
          <>
            <section className="b2-cartao space-y-3 p-4" aria-labelledby="t-link">
              <h2 id="t-link" className="text-[15px] font-bold">Seu link</h2>
              <p className="b2-num break-all rounded-xl bg-b2-sup2 px-3 py-2.5 text-[14px]">{link}</p>
              <div className="grid grid-cols-2 gap-2">
                <BotaoCopiar texto={link} rotulo="Copiar link" className="w-full" />
                <a href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noopener noreferrer" className="b2-botao w-full"><Icone nome="conversa" tamanho={18} />WhatsApp</a>
              </div>
            </section>
            <section className="b2-cartao p-4" aria-labelledby="t-res">
              <h2 id="t-res" className="text-[15px] font-bold">Resultado</h2>
              <div className="mt-2 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-xl bg-b2-sup2 px-2 py-3"><p className="b2-num text-[24px] font-bold">{ind.cliques}</p><p className="text-[12px] text-b2-suave">cliques</p></div>
                <div className="rounded-xl bg-b2-sup2 px-2 py-3"><p className="b2-num text-[24px] font-bold text-b2-ouro-texto">{ind.compras.length}</p><p className="text-[12px] text-b2-suave">compraram</p></div>
              </div>
              {ind.compras.length > 0 && (
                <ul className="mt-3 divide-y divide-b2-borda">
                  {ind.compras.map((c) => (
                    <li key={c.id} className="flex items-center justify-between py-2.5 text-[14px]">
                      <span>{primeiroNome(c.nome)} · {c.quando ? dataCurta(c.quando.slice(0, 10)) : ''}</span>
                      <span className={`text-[12px] font-semibold ${c.premiada ? 'text-b2-bom-texto' : 'text-b2-ouro-texto'}`}>{c.premiada ? 'Prêmio liberado' : 'Prêmio a liberar'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        <p className="pb-2 text-center text-[12px] leading-snug text-b2-fraco">O prêmio é liberado pela equipe do BarberMeta depois que a compra é confirmada. Compra cancelada ou reembolsada não conta.</p>
      </div>
    </main>
  )
}
