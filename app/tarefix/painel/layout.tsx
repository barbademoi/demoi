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
import { extrafixLiberado, tarefixLiberado } from '@/lib/tarefix/extrafix'
import OfertaAppsPopup from '@/components/apps/OfertaAppsPopup'
import MeusApps from '@/components/apps/MeusApps'
import { appsDaConta } from '@/lib/apps/conta'
import { metadataExtrafix } from '@/lib/tarefix/metadataExtrafix'

export const dynamic = 'force-dynamic'

/** Conta só Extrafix: título, ícone e "tela inicial" com o nome Extrafix. */
export async function generateMetadata(): Promise<Metadata> {
  const s = await sessaoDono()
  if (typeof s === 'string' || tarefixLiberado(s.empresa)) return {}
  return { title: { default: 'Extrafix', template: '%s · Extrafix' }, ...metadataExtrafix('/extrafix/manifest.webmanifest') }
}

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const s = await exigirDono()
  const { empresa, userId, unidades } = s
  // Resumo do fechamento (sem cron): gravado na primeira abertura do painel depois do horário.
  await garantirResumoDiario(empresa)
  const [naoLidos, admin, equipe, apps] = await Promise.all([contarAvisosNaoLidos(empresa.id), ehAdmin(userId), contarEquipe(empresa.id), appsDaConta(userId).catch(() => null)])
  const onde = tarefixLiberado(empresa) ? 'tarefix' : 'extrafix'
  return (
    <div className="min-h-dvh lg:pl-60" data-marca={tarefixLiberado(empresa) ? undefined : 'extrafix'}>
      <SincronizarPushDono />
      {/* oferta cruzada: o app que a conta ainda não tem (BarberMeta, Tarefix ou Extrafix) */}
      <OfertaAppsPopup onde={onde} paginas={['/tarefix/painel', '/tarefix/painel/*']} tem={apps} />
      <header className="flex items-center justify-between px-4 pt-5 lg:hidden">
        {tarefixLiberado(empresa) ? <Logo className="text-2xl" /> : <LogoExtrafix tamanho={22} sobre="claro" />}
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
      <main className="mx-auto max-w-3xl px-4 pb-28 pt-5 lg:px-8 lg:pb-12 lg:pt-10">{children}</main>
    </div>
  )
}
