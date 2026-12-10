import type { Metadata } from 'next'
import Pagina from '@/app/admin/vendas/produtos/page'
import { BASE_FIRE_V2, usarBaseFire } from '@/lib/centralVendas/rota'
import MolduraCentral from '../MolduraCentral'

// A mesma tela da Central (app laranja), dentro do 2.0.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Produtos · Demôi Fire' }

export default function Page() {
  usarBaseFire(BASE_FIRE_V2)
  return (
    <MolduraCentral>
      <Pagina />
    </MolduraCentral>
  )
}
