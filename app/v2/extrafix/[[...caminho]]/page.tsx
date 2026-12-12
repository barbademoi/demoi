import { notFound } from 'next/navigation'
import { sessaoDono } from '@/lib/tarefix/dono'
import { usarPainelV2 } from '@/lib/tarefix/rotaPainel'
import { PAINEL_TF, v2ParaPainel } from '@/lib/tarefix/rotaV2'
import { acharTela } from '../../tarefix/telas'

export const dynamic = 'force-dynamic'

type Props = { params: { caminho?: string[] }; searchParams: Record<string, string | string[] | undefined> }

/** /v2/extrafix/mes → 'vendas/mes'; /v2/extrafix/planos → 'plano-vendas'. */
function telaDe(p: Props['params']) {
  const v2 = ['/v2/extrafix', ...(p.caminho ?? [])].join('/')
  const painel = v2ParaPainel(v2) ?? ''
  const t = acharTela(painel.slice(PAINEL_TF.length + 1))
  return t?.extrafix ? t : null
}

export function generateMetadata({ params }: Props) {
  const t = telaDe(params)
  return { title: t ? `${t.titulo} · Turbo de Vendas` : 'Turbo de Vendas' }
}

/** Cada tela de vendas (Extrafix), aberta dentro do 2.0. */
export default async function TelaExtrafixV2({ params, searchParams }: Props) {
  usarPainelV2()
  // sem o app (ou sem login): a casca mostra o convite; a tela não abre nem redireciona para fora
  if (typeof (await sessaoDono()) === 'string') return null
  const t = telaDe(params)
  if (!t) notFound()
  const { Pagina } = t
  return <Pagina params={t.params} searchParams={searchParams} />
}
