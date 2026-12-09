import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarTelaBarbeiro } from '@/lib/bm2/barbeiro'
import { carregarExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import TelaBarbeiroV2 from './TelaBarbeiroV2'

export function generateMetadata({ params }: { params: { codigo: string } }): Metadata {
  return { manifest: `/b2/${encodeURIComponent(params.codigo)}/manifest.webmanifest` }
}

export default async function PaginaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const db = createAdminClient()
  const r = await carregarTelaBarbeiro(db, params.codigo)
  if (r.tipo === 'nao_existe') notFound()
  // Barbearia sem o 2.0: segue para a tela de sempre.
  if (r.tipo === 'sem_bm2') redirect(`/b/${encodeURIComponent(r.codigo)}`)
  const x = await carregarExtrasBarbeiro(db, r.tela)
  return <TelaBarbeiroV2 t={r.tela} x={x} />
}
