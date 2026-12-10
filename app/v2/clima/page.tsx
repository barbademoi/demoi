import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { lerElogios, lerTermometro } from '@/lib/bm2/fase3'
import { ROSTOS_TERMOMETRO, TERMOMETRO_MINIMO } from '@/lib/bm2/fase3Regras'
import { primeiroNome, dataCurta } from '@/lib/bm2/formato'
import { hojeSP } from '@/lib/tarefix/datas'

function rosto(media: number) {
  return ROSTOS_TERMOMETRO[Math.min(4, Math.max(0, Math.round(media) - 1))]
}

export default async function ClimaV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/clima')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')
  const admin = createAdminClient()
  const hoje = hojeSP()
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const [elogios, semanas, { data: equipeRaw }] = await Promise.all([
    lerElogios(admin, b.id, desde),
    lerTermometro(admin, b.id, 8, hoje),
    supabase.from('barbeiros').select('id, nome, foto_url').eq('barbearia_id', b.id).eq('ativo', true).order('nome'),
  ])
  const equipe = (equipeRaw ?? []) as { id: string; nome: string; foto_url: string | null }[]
  const nomePor = new Map(equipe.map((x) => [x.id, x.nome]))
  const recebidos = new Map<string, number>()
  for (const e of elogios) recebidos.set(e.para, (recebidos.get(e.para) ?? 0) + 1)
  const ranking = equipe.map((x) => ({ ...x, n: recebidos.get(x.id) ?? 0 })).sort((a, c) => c.n - a.n)
  const ultima = [...semanas].reverse().find((s) => s.media != null) ?? null
  const max = Math.max(1, ...ranking.map((r) => r.n))

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Clima da equipe" subtitulo="Elogios entre colegas e o termômetro da semana" voltar="/v2/mais" />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao b2-brilho p-5" aria-labelledby="t-termo">
          <h2 id="t-termo" className="text-[15px] font-bold">Termômetro da equipe</h2>
          <p className="mt-0.5 text-[12px] text-b2-suave">Toda semana cada barbeiro responde &quot;como foi sua semana?&quot; na tela dele. Você só vê a média, e só com {TERMOMETRO_MINIMO} respostas ou mais.</p>
          {ultima?.media != null ? (
            <div className="mt-3 flex items-center gap-4">
              <span className="text-[52px] leading-none" aria-hidden>{rosto(ultima.media).emoji}</span>
              <div>
                <p className="b2-num text-[30px] font-extrabold leading-none">{String(ultima.media).replace('.', ',')}<span className="text-[15px] text-b2-suave"> de 5</span></p>
                <p className="text-[13px] text-b2-suave">Semana de {dataCurta(ultima.semana)} · {ultima.respostas} respostas</p>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-[14px] text-b2-suave">Ainda não tem respostas suficientes. Avise a equipe que a pergunta aparece na tela 2.0 deles.</p>
          )}
          {semanas.length > 1 && (
            <div className="mt-4 flex items-end gap-1.5" aria-label="Média das últimas semanas">
              {semanas.map((s) => (
                <div key={s.semana} className="flex flex-1 flex-col items-center gap-1">
                  <div className="flex h-16 w-full items-end rounded-md bg-b2-sup3">
                    <div className={`w-full rounded-md ${s.media == null ? '' : s.media >= 3.5 ? 'bg-b2-bom' : s.media >= 2.5 ? 'bg-b2-ouro-dado' : 'bg-b2-alerta'}`} style={{ height: s.media == null ? '0%' : `${(s.media / 5) * 100}%` }} />
                  </div>
                  <span className="text-[10px] text-b2-fraco">{dataCurta(s.semana).split(' ')[0]}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-elog">
          <h2 id="t-elog" className="text-[15px] font-bold">Elogios dos últimos 30 dias</h2>
          {elogios.length === 0 ? (
            <p className="mt-1 text-[13px] text-b2-suave">Nenhum ainda. Cada barbeiro pode mandar até 3 elogios por semana pela tela dele.</p>
          ) : (
            <>
              <ul className="mt-3 space-y-2">
                {ranking.filter((r) => r.n > 0).map((r) => (
                  <li key={r.id} className="flex items-center gap-3">
                    <Avatar nome={r.nome} foto={r.foto_url} tamanho={28} />
                    <span className="w-24 truncate text-[14px]">{primeiroNome(r.nome)}</span>
                    <span className="h-2.5 flex-1 rounded-full bg-b2-sup3"><span className="block h-full rounded-full bg-b2-ouro-dado" style={{ width: `${(r.n / max) * 100}%` }} /></span>
                    <span className="b2-num w-6 text-right text-[14px] font-semibold">{r.n}</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-4 divide-y divide-b2-borda">
                {elogios.slice(0, 15).map((e) => (
                  <li key={e.id} className="py-2.5 text-[14px]">
                    <p><strong>{primeiroNome(nomePor.get(e.de) ?? '?')}</strong> → <strong>{primeiroNome(nomePor.get(e.para) ?? '?')}</strong>: {e.motivo}</p>
                    {e.texto && <p className="text-[13px] text-b2-suave">&ldquo;{e.texto}&rdquo;</p>}
                    <p className="text-[11px] text-b2-fraco">{dataCurta(e.criadoEm.slice(0, 10))}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
        <p className="pb-2 text-center text-[12px] text-b2-fraco">Dica: leia um elogio em voz alta na reunião da semana.</p>
      </div>
    </main>
  )
}
