import type { Metadata } from 'next'
import { ehUnidade, exigirDono, sessaoDono } from '@/lib/tarefix/dono'
import { SeletorUnidade } from '@/components/tarefix/SeletorUnidade'
import { Nav, Sininho } from '@/components/tarefix/Nav'
import { contarAvisosNaoLidos, garantirResumoDiario } from '@/lib/tarefix/painelHoje'
import { Logo } from '@/components/tarefix/Logo'
import { BotaoAtualizar } from '@/components/tarefix/BotaoAtualizar'
import { ehAdmin } from '@/lib/tarefix/acessos'
import { contarEquipe } from '@/lib/tarefix/meuDia'
import { SincronizarPushDono } from '@/components/tarefix/SincronizarPushDono'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { extrafixLiberado, marcaDoPainel, painelPausado, situacaoDoTarefix, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { AvisoRenovarTarefix, RenovarTarefix } from '@/components/tarefix/RenovarTarefix'
import { BotaoSair } from '@/components/tarefix/BotaoSair'
import { CartaoNovaUnidade } from '@/components/tarefix/CartaoNovaUnidade'
import { hojeSP } from '@/lib/tarefix/datas'
import OfertaAppsPopup from '@/components/apps/OfertaAppsPopup'
import DepoimentoPopup from '@/components/depoimento/DepoimentoPopup'
import MeusApps from '@/components/apps/MeusApps'
import { appsDaConta } from '@/lib/apps/conta'
import { metadataExtrafix } from '@/lib/tarefix/metadataExtrafix'
import { situacaoAvisosDono } from '@/lib/tarefix/saudeAvisos'
import { AvisoAvisosDono } from '@/components/tarefix/AvisoAvisosDono'

export const dynamic = 'force-dynamic'

/** Conta só Extrafix: título, ícone e "tela inicial" com o nome Extrafix. */
export async function generateMetadata(): Promise<Metadata> {
  const s = await sessaoDono()
  if (typeof s === 'string' || marcaDoPainel(s.empresa) === 'tarefix') return {}
  return { title: { default: 'Extrafix', template: '%s · Extrafix' }, ...metadataExtrafix('/extrafix/manifest.webmanifest') }
}

/** O que o dono deixa de saber sem os avisos, pelo que a conta tem. */
function doQueAvisa(extrafix: boolean, tarefix: boolean): string {
  if (extrafix && tarefix) return 'cada venda e cada tarefa da equipe'
  return extrafix ? 'cada venda da equipe' : 'cada tarefa da equipe'
}

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const s = await exigirDono()
  const { empresa, userId, unidades } = s
  // Resumo do fechamento (sem cron): gravado na primeira abertura do painel depois do horário.
  await garantirResumoDiario(empresa)
  const [naoLidos, admin, equipe, apps, avisos] = await Promise.all([
    contarAvisosNaoLidos(empresa.id),
    ehAdmin(userId),
    contarEquipe(empresa.id),
    appsDaConta(userId).catch(() => null),
    situacaoAvisosDono(s.principalId, s.dono.id),
  ])
  const hoje = hojeSP()
  const onde = marcaDoPainel(empresa, hoje)
  const situacao = situacaoDoTarefix(empresa, hoje)
  // Tarefix vencido (passou a tolerância) e sem o Extrafix: o painel é só a renovação
  if (painelPausado(empresa, hoje)) {
    return (
      <div className="min-h-dvh">
        <header className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pt-5 lg:px-8">
          <Logo className="text-2xl" />
          <SeletorUnidade atualId={empresa.id} unidades={unidades} compacto />
        </header>
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 lg:px-8">
          <RenovarTarefix situacao={situacao} hoje={hoje} barbearia={empresa.nome} extrafix={false} voltar={false} />
          <div className="mx-auto mt-4 max-w-md">
            <BotaoSair className="tf-botao2 w-full" rotulo="Sair da conta" />
          </div>
        </main>
      </div>
    )
  }
  return (
    <div className="min-h-dvh lg:pl-60" data-marca={onde === 'tarefix' ? undefined : 'extrafix'}>
      <SincronizarPushDono />
      {/* oferta cruzada: o app que a conta ainda não tem (BarberMeta, Tarefix ou Extrafix) */}
      <OfertaAppsPopup onde={onde} paginas={['/tarefix/painel', '/tarefix/painel/*']} tem={apps} />
      {/* depoimento premiado: 10 vagas, 1 ano de qualquer app */}
      <DepoimentoPopup onde={onde} paginas={['/tarefix/painel', '/tarefix/painel/*']} href="/tarefix/painel/depoimento" />
      <header className="flex items-center justify-between px-4 pt-5 lg:hidden">
        {onde === 'tarefix' ? <Logo className="text-2xl" /> : <LogoExtrafix tamanho={22} sobre="claro" />}
        <div className="flex min-w-0 items-center gap-2">
          <SeletorUnidade atualId={empresa.id} unidades={unidades} compacto />
          <BotaoAtualizar intervaloSeg={60} />
          <Sininho naoLidos={naoLidos} />
        </div>
      </header>
      {/* Meus apps à mostra no celular (no computador ficam no topo do menu lateral) */}
      <div className="px-4 pt-3 lg:hidden">
        <MeusApps onde={onde} tema="tf" tem={apps} variante="faixa" />
      </div>
      {/* numa unidade o menu é sempre o da equipe (o Meu dia do dono fica na principal) */}
      <Nav
        nomeEmpresa={empresa.nome}
        naoLidos={naoLidos}
        admin={admin}
        equipe={equipe > 0 || ehUnidade(s)}
        extrafix={extrafixLiberado(empresa)}
        soExtrafix={!tarefixLiberado(empresa)}
        apps={apps}
        empresaId={empresa.id}
        unidades={unidades}
      />
      <main className="mx-auto max-w-3xl px-4 pb-28 pt-5 lg:px-8 lg:pb-12 lg:pt-10">
        {/* Tarefix anual: perto de vencer, vencido na tolerância ou pausado (com o Extrafix ativo) */}
        <div className="mb-4 empty:hidden">
          <AvisoRenovarTarefix situacao={situacao} />
        </div>
        {/* o dono não recebe os avisos no celular (nunca ligou ou o celular parou de mostrar) */}
        {avisos.tipo !== 'ok' && <AvisoAvisosDono situacao={avisos} doQue={doQueAvisa(extrafixLiberado(empresa), tarefixLiberado(empresa))} />}
        {/* uma barbearia só: convite para adicionar outra (só na tela inicial; "Agora não" some por 30 dias) */}
        <CartaoNovaUnidade mostrar={unidades.length === 1} app={onde} />
        {children}
      </main>
    </div>
  )
}
