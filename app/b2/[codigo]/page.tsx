import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarTelaBarbeiro } from '@/lib/bm2/barbeiro'
import { carregarExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import { naoLidas } from '@/lib/bm2/gerenteServidor'
import TelaBarbeiroV2, { type UltimaDoGerente } from './TelaBarbeiroV2'

export function generateMetadata({ params }: { params: { codigo: string } }): Metadata {
  return { manifest: `/b2/${encodeURIComponent(params.codigo)}/manifest.webmanifest` }
}

export default async function PaginaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const db = createAdminClient()
  const r = await carregarTelaBarbeiro(db, params.codigo)
  if (r.tipo === 'nao_existe') notFound()
  // Barbearia sem o 2.0: segue para a tela de sempre.
  if (r.tipo === 'sem_bm2') redirect(`/b/${encodeURIComponent(r.codigo)}`)
  const [x, gerente] = await Promise.all([carregarExtrasBarbeiro(db, r.tela), ultimaDoGerente(db, r.tela.barbeiro.id)])
  return <TelaBarbeiroV2 t={r.tela} x={x} gerente={gerente} />
}

/** A última mensagem do gerente para o barbeiro, dos últimos 3 dias. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function ultimaDoGerente(db: any, barbeiroId: string): Promise<UltimaDoGerente | null> {
  try {
    const desde = new Date(Date.now() - 3 * 86_400_000).toISOString()
    const { data } = await db.from('bm2_mensagens').select('titulo, corpo, barbearia_id')
      .eq('destino', barbeiroId).gte('criada_em', desde).order('criada_em', { ascending: false }).limit(1).maybeSingle()
    if (!data) return null
    return { titulo: data.titulo, corpo: data.corpo, naoLidas: await naoLidas(db, data.barbearia_id, barbeiroId) }
  } catch {
    return null
  }
}
