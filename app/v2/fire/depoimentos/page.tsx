import type { Metadata } from 'next'
import Pagina from '@/app/admin/vendas/depoimentos/page'
import { BASE_FIRE_V2, usarBaseFire } from '@/lib/centralVendas/rota'
import MolduraCentral from '../MolduraCentral'

// A mesma tela da Central (app laranja), dentro do 2.0.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Depoimentos · Demôi Fire' }

export default function Page(props: Parameters<typeof Pagina>[0]) {
  usarBaseFire(BASE_FIRE_V2)
  return (
    <MolduraCentral>
      <Pagina {...props} />
    </MolduraCentral>
  )
}
