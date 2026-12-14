import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { carregarTelaBarbeiro } from '@/lib/bm2/barbeiro'
import { carregarExtrasBarbeiro } from '@/lib/bm2/extrasBarbeiro'
import { naoLidas } from '@/lib/bm2/gerenteServidor'
import { lerPartesDaBarbearia } from '@/lib/bm2/partesServidor'
import TelaBarbeiroV2, { type UltimaDoGerente, type PartesDoBarbeiro } from './TelaBarbeiroV2'

export function generateMetadata({ params }: { params: { codigo: string } }): Metadata {
  return { manifest: `/b2/${encodeURIComponent(params.codigo)}/manifest.webmanifest` }
}

export default async function PaginaBarbeiroV2({ params }: { params: { codigo: string } }) {
  const db = createAdminClient()
  const r = await carregarTelaBarbeiro(db, params.codigo)
  if (r.tipo === 'nao_existe') notFound()
  // Barbearia sem o 2.0: segue para a tela de sempre.
  if (r.tipo === 'sem_bm2') redirect(`/b/${encodeURIComponent(r.codigo)}`)
  const [x, gerente, partes] = await Promise.all([
    carregarExtrasBarbeiro(db, r.tela),
    ultimaDoGerente(db, r.tela.barbeiro.id),
    partesDoBarbeiro(db, r.tela.barbearia.id, r.tela.barbeiro.id, r.tela.ciclo),
  ])
  return <TelaBarbeiroV2 t={r.tela} x={x} gerente={gerente} partes={partes} />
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

/** De onde vem o faturamento do barbeiro: o último mês com o relatório do sistema salvo. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function partesDoBarbeiro(db: any, barbeariaId: string, barbeiroId: string, ate: { mes: number; ano: number }): Promise<PartesDoBarbeiro | null> {
  try {
    const r = await lerPartesDaBarbearia(db, barbeariaId, ate)
    const eu = r?.atual.dados.barbeiros.find((b) => b.barbeiro_id === barbeiroId)
    if (!r || !eu) return null
    return { mes: r.atual.mes, partes: eu.partes, extras: r.atual.dados.extras }
  } catch {
    return null
  }
}
