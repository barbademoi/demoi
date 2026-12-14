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
import EscolherMetal from '@/components/bm2/EscolherMetal'
import { metalValido } from '@/lib/bm2/metal'
import { createAdminClient } from '@/lib/supabase/admin'
import CartaoTv from './CartaoTv'
import AtivarAvisos from '@/components/bm2/AtivarAvisos'
import { NOME_TAREFAS, NOME_TURBO } from '@/lib/bm2/nomesApps'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'

type ItemNovo = { href: string; rotulo: string; detalhe: string; icone: NomeIcone }

const GRUPOS: { titulo: string; itens: ItemNovo[] }[] = [
  {
    titulo: 'Campanha, vendas e rotina',
    itens: [
      { href: '/v2/campanha', rotulo: 'Campanha de pontos', detalhe: 'O que vale ponto, prêmios, bônus e regras do mês', icone: 'trofeu' },
      { href: '/v2/pontos', rotulo: 'Pontos da equipe', detalhe: 'Ranking com prêmios, correções e fechar o mês', icone: 'grafico' },
      { href: '/v2/extrafix', rotulo: NOME_TURBO, detalhe: 'Vendas de extras de cada barbeiro, que já viram pontos na campanha', icone: 'foguete' },
      { href: '/v2/extrafix/turbo', rotulo: 'Pontos do Turbo', detalhe: 'Em que serviço da campanha cada extra pontua', icone: 'trofeu' },
      { href: '/v2/tarefix', rotulo: NOME_TAREFAS, detalhe: 'Rotina e tarefas da equipe, com lembrete no celular', icone: 'missao' },
    ],
  },
  {
    titulo: 'Sua barbearia',
    itens: [
      { href: '/v2/comecar', rotulo: 'Primeiros passos', detalhe: 'O que falta para o BarberMeta ficar pronto', icone: 'brilho' },
      { href: '/v2/metas', rotulo: 'Metas do mês', detalhe: 'Faixas, simulador e meta sugerida', icone: 'metas' },
      { href: '/v2/metas/editar', rotulo: 'Cadastrar metas', detalhe: 'Faixas da casa e de cada barbeiro', icone: 'metas' },
      { href: '/v2/ajustes', rotulo: 'Configurações', detalhe: 'Dados, operação, equipe e senha', icone: 'ajustes' },
      { href: '/v2/como-usar', rotulo: 'Como usar', detalhe: 'O guia de cada tela do 2.0', icone: 'ajuda' },
    ],
  },
  {
    titulo: 'Equipe',
    itens: [
      { href: '/v2/equipe?aba=niveis', rotulo: 'Níveis e missões', detalhe: 'Júnior, pleno e sênior de cada barbeiro', icone: 'nivel' },
      { href: '/v2/equipe?aba=ticket', rotulo: 'Ticket e produtos', detalhe: 'Ticket de cada um contra o da equipe', icone: 'grafico' },
    ],
  },
  {
    titulo: 'Negócio',
    itens: [
      { href: '/v2/financeiro', rotulo: 'Financeiro', detalhe: 'Caixa, contas a pagar e a receber, folha da equipe', icone: 'dinheiro' },
      { href: '/v2/clientes', rotulo: 'Clientes', detalhe: 'Atrasados, melhores clientes, clube e combo', icone: 'equipe' },
      { href: '/v2/clientes/mensagens', rotulo: 'Mensagens para clientes', detalhe: 'WhatsApp com o texto pronto para sumidos, novos e clube', icone: 'enviar' },
      { href: '/v2/conectar/agenda-servico', rotulo: 'Conectar o Agenda Serviço', detalhe: 'Atualize os números do mês com um toque', icone: 'atualizar' },
      { href: '/v2/placar', rotulo: 'Placar da equipe', detalhe: 'Meta, tarefas e vendas de cada barbeiro', icone: 'trofeu' },
      { href: '/v2/rede', rotulo: 'Rede', detalhe: 'Compare as suas unidades', icone: 'equipe' },
      { href: '/v2/pergunte', rotulo: 'Pergunte ao BarberMeta', detalhe: 'Respostas com os números da casa', icone: 'conversa' },
      { href: '/v2/retrospectiva', rotulo: 'Retrospectiva', detalhe: 'O mês e o ano em números, para os stories', icone: 'filme' },
      { href: '/v2/indique', rotulo: 'Indique e ganhe', detalhe: 'Indique outro dono e ganhe 1 ano de BarberMeta', icone: 'link' },
    ],
  },
]

const ATALHOS: { href: string; rotulo: string; icone: NomeIcone }[] = [
  { href: '/dashboard/lancamento-diario', rotulo: 'Lançamento completo (comandas do dia)', icone: 'calendario' },
  { href: '/dashboard/feedback-cliente', rotulo: 'Feedback dos clientes', icone: 'estrela' },
  { href: '/dashboard/brindoleta', rotulo: 'Brindoleta', icone: 'presente' },
]


export default async function MaisV2({ searchParams }: { searchParams: { tv?: string } }) {
  const codigoTv = /^[A-Za-z0-9]{6}$/.test(searchParams.tv ?? '') ? String(searchParams.tv).toUpperCase() : null
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(`/login?proximo=${encodeURIComponent(codigoTv ? `/v2/mais?tv=${codigoTv}` : '/v2/mais')}`)
  const b = await lerBarbeariaDoUsuario(supabase, user.id)
  if (!b) redirect('/dashboard?v1=1')

  const { data: barbeirosRaw } = await supabase
    .from('barbeiros')
    .select('id, nome, foto_url, link_codigo, tipo')
    .eq('barbearia_id', b.id)
    .eq('ativo', true)
    .order('nome')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const [{ data: cfg }, fire] = await Promise.all([
    admin.from('bm2_barbearias').select('tv_token, tv_mostrar_valores, metal').eq('barbearia_id', b.id).maybeSingle(),
    usuarioEhAdminFire(user),
  ])

  const barbeiros = ((barbeirosRaw ?? []) as { id: string; nome: string; foto_url: string | null; link_codigo: string | null; tipo: string | null }[])
    .filter((x) => x.tipo !== 'recepcionista' && x.link_codigo)

  return (
    <main className="b2-entra">
      <Cabecalho titulo="Mais" subtitulo={b.nome} />
      <div className="space-y-4 px-4 b2-colunas">
        {fire && (
          <Link href="/v2/fire" className="b2-cartao b2-brilho flex items-center gap-3 overflow-hidden p-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl b2-metal-fundo text-b2-sobre-ouro"><Icone nome="fogo" tamanho={22} /></span>
            <span className="min-w-0 flex-1">
              <span className="b2-titulo block text-[16px] font-bold">Demôi Fire</span>
              <span className="block text-[12px] text-b2-suave">Vendas, lucro e pendências, sem sair do 2.0</span>
            </span>
            <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
          </Link>
        )}
        <AtivarAvisos
          alvo="dono"
          itens={[
            'Entre o dia 10 e o 20: quem está bem abaixo do ritmo da meta.',
            'No início do mês: a retrospectiva do mês que fechou.',
            ...(fire ? ['Demôi Fire: cada venda paga, Pix para aprovar, depoimento novo e o fechamento das 8h.'] : []),
          ]}
        />

        {GRUPOS.map((g) => (
          <section key={g.titulo} className="b2-cartao overflow-hidden" aria-label={g.titulo}>
            <h2 className="px-4 pb-1 pt-4 font-semibold">{g.titulo}</h2>
            <ul className="divide-y divide-b2-borda">
              {g.itens.map((a) => (
                <li key={a.href}>
                  <Link href={a.href} className="flex min-h-[56px] items-center gap-3 px-4 py-3 text-[14px]">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-b2-ouro/10 text-b2-ouro-texto"><Icone nome={a.icone} tamanho={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{a.rotulo}</span>
                      <span className="block text-[12px] text-b2-suave">{a.detalhe}</span>
                    </span>
                    <Icone nome="seta" tamanho={18} className="text-b2-fraco" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <section className="b2-cartao p-4" aria-labelledby="t-aparencia">
          <h2 id="t-aparencia" className="mb-3 font-semibold">Aparência</h2>
          <TrocarTema />
          <h3 className="mb-2 mt-4 text-[13px] font-semibold text-b2-suave">Metal do visual</h3>
          <EscolherMetal atual={metalValido(cfg?.metal)} />
        </section>

        <section className="b2-cartao overflow-hidden" aria-labelledby="t-ferramentas">
          <h2 id="t-ferramentas" className="px-4 pb-1 pt-4 font-semibold">Ferramentas</h2>
          <p className="px-4 pb-2 text-[12px] text-b2-suave">Abrem no painel de sempre, com os mesmos dados.</p>
          <ul className="divide-y divide-b2-borda">
            {ATALHOS.map((a) => (
              <li key={a.rotulo}>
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
          <section id="links" className="b2-cartao scroll-mt-4 p-4" aria-labelledby="t-links">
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

        <CartaoTv site={SITE} tokenInicial={cfg?.tv_token ?? null} valoresInicial={!!cfg?.tv_mostrar_valores} codigoInicial={codigoTv} />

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
