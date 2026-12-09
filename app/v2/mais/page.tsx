import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { logout } from '@/app/login/actions'
import { lerBarbeariaDoUsuario } from '@/lib/bm2/dono'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import Cabecalho from '@/components/bm2/Cabecalho'
import Avatar from '@/components/bm2/Avatar'
import BotaoCopiar from '@/components/bm2/BotaoCopiar'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import TrocarTema from '@/components/bm2/TrocarTema'

const ATALHOS: { href: string; rotulo: string; icone: NomeIcone }[] = [
  { href: '/dashboard/metas', rotulo: 'Editar metas', icone: 'metas' },
  { href: '/dashboard/campanha', rotulo: 'Campanha de pontos', icone: 'trofeu' },
  { href: '/dashboard/lancamento-diario', rotulo: 'Lançamento completo (comandas do dia)', icone: 'calendario' },
  { href: '/dashboard/feedback-cliente', rotulo: 'Feedback dos clientes', icone: 'estrela' },
  { href: '/dashboard/brindoleta', rotulo: 'Brindoleta', icone: 'presente' },
  { href: '/dashboard/historico-lancamentos', rotulo: 'Histórico de lançamentos', icone: 'grafico' },
  { href: '/dashboard/fechar-mes', rotulo: 'Fechar o mês', icone: 'ok' },
]

const VEM_AI = [
  'Lançar falando: você fala o total de cada um e o app preenche',
  'Foto do caderno: tira a foto e o app lê os números',
  'Pergunte ao BarberMeta: "quem mais cresceu este mês?"',
  'Modo TV: o ranking na tela da barbearia',
  'Missões da semana e níveis do barbeiro',
  'Retrospectiva do mês para mandar no grupo',
]

export default async function MaisV2() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2/mais')
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const { data: barbeirosRaw } = await supabase
    .from('barbeiros')
    .select('id, nome, foto_url, link_codigo, tipo')
    .eq('barbearia_id', b.id)
    .eq('ativo', true)
    .order('nome')
  const barbeiros = ((barbeirosRaw ?? []) as { id: string; nome: string; foto_url: string | null; link_codigo: string | null; tipo: string | null }[])
    .filter((x) => x.tipo !== 'recepcionista' && x.link_codigo)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Mais" subtitulo={b.nome} />
      <div className="space-y-4 px-4">
        <section className="b2-cartao p-4" aria-labelledby="t-aparencia">
          <h2 id="t-aparencia" className="mb-3 font-semibold">Aparência</h2>
          <TrocarTema />
        </section>

        <section className="b2-cartao overflow-hidden" aria-labelledby="t-ferramentas">
          <h2 id="t-ferramentas" className="px-4 pb-1 pt-4 font-semibold">Ferramentas</h2>
          <p className="px-4 pb-2 text-[12px] text-b2-suave">Abrem no painel de sempre, com os mesmos dados.</p>
          <ul className="divide-y divide-b2-borda">
            {ATALHOS.map((a) => (
              <li key={a.href}>
                <Link href={a.href} className="flex min-h-[52px] items-center gap-3 px-4 py-3 text-[14px]">
                  <Icone nome={a.icone} tamanho={20} className="text-b2-ouro-texto" />
                  <span className="flex-1">{a.rotulo}</span>
                  <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
                </Link>
              </li>
            ))}
            <li>
              <Link href="/dashboard?v1=1" className="flex min-h-[52px] items-center gap-3 px-4 py-3 text-[14px]">
                <Icone nome="hoje" tamanho={20} className="text-b2-suave" />
                <span className="flex-1">Abrir o painel de sempre (1.0)</span>
                <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
              </Link>
            </li>
          </ul>
        </section>

        {barbeiros.length > 0 && (
          <section className="b2-cartao p-4" aria-labelledby="t-links">
            <h2 id="t-links" className="font-semibold">Tela 2.0 dos barbeiros</h2>
            <p className="mb-3 text-[12px] text-b2-suave">Mande o link para cada um. O link de sempre (/b/…) continua funcionando igual.</p>
            <ul className="space-y-2">
              {barbeiros.map((x) => (
                <li key={x.id} className="flex items-center gap-3">
                  <Avatar nome={x.nome} foto={x.foto_url} tamanho={32} />
                  <Link href={`/b2/${x.link_codigo}`} target="_blank" className="min-w-0 flex-1 truncate text-[14px]">{x.nome}</Link>
                  <BotaoCopiar texto={`${SITE}/b2/${x.link_codigo}`} rotulo="Copiar" className="min-h-[36px] px-3 text-[13px]" />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="b2-cartao p-4" aria-labelledby="t-vem">
          <h2 id="t-vem" className="font-semibold">O que vem aí no 2.0</h2>
          <ul className="mt-2 space-y-1.5 text-[13px] text-b2-suave">
            {VEM_AI.map((t) => (
              <li key={t} className="flex gap-2"><span className="text-b2-ouro-texto" aria-hidden>•</span>{t}</li>
            ))}
          </ul>
        </section>

        <form action={logout}>
          <button type="submit" className="b2-botao-2 w-full">
            <Icone nome="sair" tamanho={18} />Sair
          </button>
        </form>
        <p className="pb-2 text-center text-[12px] text-b2-fraco">BarberMeta 2.0 · versão de teste</p>
      </div>
    </main>
  )
}
