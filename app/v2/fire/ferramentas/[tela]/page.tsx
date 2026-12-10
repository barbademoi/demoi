import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Assinaturas from '@/app/admin/assinaturas/page'
import Brindoleta from '@/app/admin/brindoleta/page'
import Chat from '@/app/admin/chat/page'
import Contas from '@/app/admin/contas/page'
import Cortesias from '@/app/admin/cortesias/page'
import Crescimento from '@/app/admin/crescimento/page'
import SaudeClientes from '@/app/admin/saude-clientes/page'
import Tarefix from '@/app/admin/tarefix/page'
import Treinamentos from '@/app/admin/treinamentos/page'
import Unidades from '@/app/admin/unidades/page'
import Uso from '@/app/admin/uso/page'
import Whatsapps from '@/app/admin/whatsapps/page'
import { BASE_FIRE_V2, usarBaseFire } from '@/lib/centralVendas/rota'
import { ehTelaAntiga, type TelaAntiga } from '@/lib/centralVendas/rotaV2'
import MolduraCentral from '../../MolduraCentral'

// As telas antigas do admin (aba Ferramentas), abertas dentro do 2.0.
export const dynamic = 'force-dynamic'

type Busca = Record<string, string | string[] | undefined>
// Cada tela tem as próprias props (algumas leem filtros da URL).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tela = (props: { searchParams?: any }) => Promise<React.JSX.Element>

const TELAS: Record<TelaAntiga, { tela: Tela; titulo: string }> = {
  cortesias: { tela: Cortesias as Tela, titulo: 'Conceder acesso' },
  tarefix: { tela: Tarefix as Tela, titulo: 'Pagamentos do Tarefix' },
  brindoleta: { tela: Brindoleta as Tela, titulo: 'Pagamentos da Brindoleta' },
  assinaturas: { tela: Assinaturas as Tela, titulo: 'Assinaturas' },
  unidades: { tela: Unidades as Tela, titulo: 'Juntar unidades' },
  contas: { tela: Contas as Tela, titulo: 'Contas' },
  'saude-clientes': { tela: SaudeClientes as Tela, titulo: 'Saúde dos clientes' },
  uso: { tela: Uso as Tela, titulo: 'Uso das barbearias' },
  crescimento: { tela: Crescimento as Tela, titulo: 'Crescimento' },
  whatsapps: { tela: Whatsapps as Tela, titulo: 'WhatsApp dos donos' },
  chat: { tela: Chat as Tela, titulo: 'Chat dos assinantes' },
  treinamentos: { tela: Treinamentos as Tela, titulo: 'Treinamentos' },
}

export function generateMetadata({ params }: { params: { tela: string } }): Metadata {
  const t = ehTelaAntiga(params.tela) ? TELAS[params.tela].titulo : 'Ferramentas'
  return { title: `${t} · Demôi Fire` }
}

export default function Page({ params, searchParams }: { params: { tela: string }; searchParams?: Busca }) {
  if (!ehTelaAntiga(params.tela)) notFound()
  usarBaseFire(BASE_FIRE_V2)
  const { tela: Tela } = TELAS[params.tela]
  return (
    <MolduraCentral>
      <Tela searchParams={searchParams ?? {}} />
    </MolduraCentral>
  )
}
