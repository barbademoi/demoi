import { exigirDono } from '@/lib/tarefix/dono'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { GuiaExtrafix } from '@/components/extrafix/GuiaExtrafix'

export const metadata = { title: 'Como usar o Extrafix' }
export const dynamic = 'force-dynamic'

/** EXTRAFIX · o passo a passo com as telas (aberto de dentro do painel). */
export default async function ComoUsarExtrafix() {
  await exigirDono()
  const video = Boolean((await lerConfigExtrafix()).video)
  return <GuiaExtrafix painel video={video} />
}
