import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { GuiaExtrafix } from '@/components/extrafix/GuiaExtrafix'

export const metadata = { title: { absolute: 'Como usar o Extrafix' } }
export const dynamic = 'force-dynamic'

/** EXTRAFIX · o mesmo guia, aberto sem login (link para mandar à equipe). */
export default async function ComoUsarExtrafixPublico() {
  const video = Boolean((await lerConfigExtrafix()).video)
  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">
      <GuiaExtrafix painel={false} video={video} />
    </main>
  )
}
