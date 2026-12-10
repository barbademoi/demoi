import { notFound, redirect } from 'next/navigation'
import { sessaoDono } from '@/lib/tarefix/dono'
import { usarPainelV2 } from '@/lib/tarefix/rotaPainel'
import { painelParaV2 } from '@/lib/tarefix/rotaV2'
import { acharTela } from '../telas'

export const dynamic = 'force-dynamic'

type Props = { params: { caminho?: string[] }; searchParams: Record<string, string | string[] | undefined> }

const caminhoDe = (p: Props['params']) => (p.caminho ?? []).join('/')

export function generateMetadata({ params }: Props) {
  const t = acharTela(caminhoDe(params))
  return { title: t ? `${t.titulo} · Tarefix` : 'Tarefix' }
}

/** Cada tela do painel do Tarefix, aberta dentro do 2.0. */
export default async function TelaTarefixV2({ params, searchParams }: Props) {
  usarPainelV2()
  // sem o app (ou sem login): a casca mostra o convite; a tela não abre nem redireciona para fora
  if (typeof (await sessaoDono()) === 'string') return null
  const caminho = caminhoDe(params)
  const t = acharTela(caminho)
  if (!t) notFound()
  // as telas de vendas moram no Extrafix
  if (t.extrafix) redirect(painelParaV2(`/tarefix/painel/${caminho}`) ?? '/v2/extrafix')
  const { Pagina } = t
  return <Pagina params={t.params} searchParams={searchParams} />
}
