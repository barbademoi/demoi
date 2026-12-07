import type { Metadata } from 'next'
import { Logo } from '@/components/tarefix/Logo'
import { carregarAcesso } from '@/lib/tarefix/sessaoColaborador'
import { montarEstado } from '@/lib/tarefix/estadoHoje'
import { horarioCurto } from '@/lib/tarefix/datas'
import { TelaPin } from './TelaPin'
import { TelaHoje } from './TelaHoje'
import { caminhoAgenda } from '@/lib/tarefix/agenda'
import { marcaDoLink } from '@/lib/tarefix/marcaDoLink'
import { versaoPublicada } from '@/lib/tarefix/versao'
import { tarefixLiberado } from '@/lib/tarefix/extrafix'

export const dynamic = 'force-dynamic'
// a venda responde na hora; a função segue viva até ~35 s insistindo na entrega ao dono
export const maxDuration = 60

export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  const xf = (await marcaDoLink(params.token)) === 'extrafix'
  return {
    title: xf ? 'Extrafix' : 'Minhas tarefas',
    robots: { index: false, follow: false },
    referrer: 'no-referrer', // o token não vaza em links externos
    // "Adicionar à tela inicial" abre direto neste link
    manifest: `/tarefix/c/${params.token}/manifest.webmanifest`,
    appleWebApp: { capable: true, title: xf ? 'Extrafix' : 'Tarefix', statusBarStyle: xf ? 'black' : 'default' },
    ...(xf ? { icons: { icon: [{ url: '/extrafix/icon.svg', type: 'image/svg+xml' }, { url: '/extrafix/favicon-32.png', sizes: '32x32', type: 'image/png' }], apple: '/extrafix/apple-touch-icon.png' } } : {}),
  }
}

export default async function PaginaColaborador({ params }: { params: { token: string } }) {
  const acesso = await carregarAcesso(params.token)

  if (acesso.estado === 'invalido') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
        <Logo className="text-5xl" />
        <h1 className="mt-4 text-xl font-extrabold">Este link não funciona mais</h1>
        <p className="text-tf-suave">Ele pode ter sido trocado ou desativado. Peça o link novo para quem cuida da equipe.</p>
      </main>
    )
  }

  if (acesso.estado === 'pausado') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
        <Logo className="text-5xl" />
        <h1 className="mt-4 text-xl font-extrabold">As tarefas estão pausadas</h1>
        <p className="text-tf-suave">
          {acesso.empresa ? `O acesso de ${acesso.empresa} está pausado` : 'O acesso está pausado'} até ser renovado. Avise quem cuida da equipe: renovou, este mesmo link volta a funcionar.
        </p>
      </main>
    )
  }

  if (acesso.estado === 'pin') {
    return <TelaPin token={params.token} nome={acesso.colaborador.nome} fotoUrl={acesso.colaborador.foto_url} empresa={acesso.empresa.nome} marcaExtrafix={(await marcaDoLink(params.token)) === 'extrafix'} soExtrafix={!tarefixLiberado(acesso.empresa)} />
  }

  const { colaborador, empresa, funcao } = acesso
  const estado = await montarEstado({ colaborador, empresa }, true)

  return (
    <TelaHoje
      token={params.token}
      colaborador={{ nome: colaborador.nome, foto_url: colaborador.foto_url, funcao }}
      empresa={{ nome: empresa.nome, logo_url: empresa.logo_url, fecha: horarioCurto(empresa.horario_fechamento), fechaHorario: empresa.horario_fechamento }}
      inicial={estado}
      agenda={caminhoAgenda(colaborador)}
      marcaExtrafix={(await marcaDoLink(params.token)) === 'extrafix'}
      soExtrafix={!tarefixLiberado(empresa)}
      versao={versaoPublicada()}
    />
  )
}
