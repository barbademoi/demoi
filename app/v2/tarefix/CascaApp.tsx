import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { ehUnidade, sessaoDono } from '@/lib/tarefix/dono'
import { contarAvisosNaoLidos, garantirResumoDiario } from '@/lib/tarefix/painelHoje'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { contarEquipe } from '@/lib/tarefix/meuDia'
import { extrafixLiberado, painelPausado, situacaoDoTarefix, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { hojeSP } from '@/lib/tarefix/datas'
import { appsDaConta } from '@/lib/apps/conta'
import { linkConhecer } from '@/lib/apps/regras'
import { NOME_TAREFAS, NOME_TURBO } from '@/lib/bm2/nomesApps'
import Icone from '@/components/bm2/Icone'
import { SeletorUnidade } from '@/components/tarefix/SeletorUnidade'
import { AvisoRenovarTarefix, RenovarTarefix } from '@/components/tarefix/RenovarTarefix'
import { CartaoNovaUnidade } from '@/components/tarefix/CartaoNovaUnidade'
import AbasApp from './AbasApp'
import LinksAppV2 from './LinksAppV2'
import '@/app/tarefix/tarefix.css'

type App = 'tarefix' | 'extrafix'

/** No 2.0 não há Tarefix nem Extrafix: são ferramentas do BarberMeta, sem os logotipos antigos. */
const NOME: Record<App, string> = { tarefix: NOME_TAREFAS, extrafix: NOME_TURBO }
const RESUMO: Record<App, string> = {
  tarefix: 'Rotina e tarefas da equipe, com lembrete no celular',
  extrafix: 'Vendas de extras que já viram pontos na campanha',
}

function Cabecalho({ app, barbearia, direita }: { app: App; barbearia?: string; direita?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl b2-metal-fundo text-b2-sobre-ouro" aria-hidden>
        <Icone nome={app === 'extrafix' ? 'foguete' : 'missao'} tamanho={21} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="b2-titulo truncate text-[20px] font-bold leading-tight">{NOME[app]}</p>
        <p className="truncate text-[13px] text-b2-suave">{barbearia ?? RESUMO[app]}</p>
      </div>
      {direita}
    </header>
  )
}

/** Quem ainda não tem o app: o convite para conhecer, sem sair do 2.0 até tocar. */
async function SemApp({ app, suspenso }: { app: App; suspenso?: boolean }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const tem = user ? await appsDaConta(user.id).catch(() => null) : null
  const href = tem ? linkConhecer(app, tem, 'menu', 'barbermeta') : app === 'tarefix' ? '/tarefix/comprar' : '/extrafix/comprar'
  return (
    <div className="tf-v2 min-w-0">
      <Cabecalho app={app} />
      <div className="px-4 pb-10 pt-2">
        <div className="b2-cartao p-6">
          {suspenso ? (
            <>
              <p className="b2-titulo text-[18px] font-bold">O acesso está suspenso</p>
              <p className="mt-2 text-[14px] text-b2-suave">Fale com o suporte para voltar a usar {app === 'extrafix' ? 'o' : 'as'} {NOME[app]}.</p>
            </>
          ) : (
            <>
              <p className="b2-titulo text-[18px] font-bold">{app === 'extrafix' ? 'O' : 'As'} {NOME[app]} ainda não {app === 'extrafix' ? 'está liberado' : 'estão liberadas'} nesta conta</p>
              <p className="mt-2 text-[14px] text-b2-suave">{RESUMO[app]}. Com o mesmo login, abre aqui dentro do BarberMeta.</p>
              <a href={href} className="b2-botao mt-5 inline-flex">
                Conhecer {app === 'extrafix' ? 'o' : 'as'} {NOME[app]}
              </a>
            </>
          )}
          <p className="mt-4 text-[13px]">
            <Link href="/v2" className="text-b2-suave underline underline-offset-4">
              Voltar para o Hoje
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

/**
 * Casca das Tarefas (o antigo Tarefix) e do Turbo de Vendas (o antigo Extrafix)
 * dentro do BarberMeta 2.0: o cabeçalho,
 * a troca de unidade, as abas e as mesmas telas do painel do Tarefix, com as
 * cores do metal da barbearia. Os dados são os da conta do Tarefix do login.
 */
export default async function CascaApp({ app, children }: { app: App; children: React.ReactNode }) {
  const s = await sessaoDono()
  if (s === 'sem-login' || s === 'sem-acesso') return <SemApp app={app} />
  if (s === 'suspenso') return <SemApp app={app} suspenso />

  const { empresa, unidades, userId } = s
  // resumo do fechamento (sem cron): gravado na primeira abertura depois do horário
  await garantirResumoDiario(empresa)
  const [naoLidos, admin, equipe] = await Promise.all([contarAvisosNaoLidos(empresa.id), ehAdmin(userId), contarEquipe(empresa.id)])
  const hoje = hojeSP()
  const situacao = situacaoDoTarefix(empresa, hoje)
  const soExtrafix = !tarefixLiberado(empresa) && extrafixLiberado(empresa)
  const mostra: App = soExtrafix ? 'extrafix' : app

  const topo = (
    <Cabecalho
      app={mostra}
      barbearia={empresa.nome}
      direita={unidades.length > 1 ? <SeletorUnidade atualId={empresa.id} unidades={unidades} compacto /> : undefined}
    />
  )

  // Tarefix vencido (passou a tolerância) e sem o Extrafix: só a renovação
  if (painelPausado(empresa, hoje)) {
    return (
      <div className="tf-v2 min-w-0">
        {topo}
        <div className="px-4 pb-10 pt-2">
          <RenovarTarefix situacao={situacao} hoje={hoje} barbearia={empresa.nome} extrafix={false} voltar={false} />
        </div>
      </div>
    )
  }

  return (
    <div className="tf-v2 min-w-0" data-app={mostra}>
      {topo}
      <AbasApp app={app} equipe={equipe > 0 || ehUnidade(s)} admin={admin} soExtrafix={soExtrafix} naoLidos={naoLidos} />
      <LinksAppV2 />
      <div className="px-4 pb-10 pt-2 lg:max-w-4xl">
        <div className="mb-4 empty:hidden">
          <AvisoRenovarTarefix situacao={situacao} />
        </div>
        <CartaoNovaUnidade mostrar={unidades.length === 1} app={mostra} paginas={['/v2/tarefix', '/v2/extrafix']} />
        {children}
      </div>
    </div>
  )
}
