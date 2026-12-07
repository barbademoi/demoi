import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { segredoCron } from '@/lib/push/config'
import { enviarFechamento } from '@/lib/centralVendas/fechamentoServidor'

/**
 * Demôi Fire · o fechamento das 8h (resumo de ontem no celular do admin).
 * Quem chama: o pg_cron, às 11h UTC (8h em Brasília), com o segredo de
 * push_config no cabeçalho x-barbermeta-cron (migração 049 do Tarefix).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

function iguais(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function GET(request: Request) {
  const doBanco = request.headers.get('x-barbermeta-cron') ?? ''
  const auth = request.headers.get('authorization') ?? ''
  const segredoEnv = process.env.CRON_SECRET
  let autorizado = !!segredoEnv && auth !== '' && iguais(auth, `Bearer ${segredoEnv}`)
  if (!autorizado && doBanco !== '') {
    const segredo = await segredoCron(createAdminClient())
    autorizado = !!segredo && iguais(doBanco, segredo)
  }
  if (!autorizado) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const r = await enviarFechamento(new Date())
  return NextResponse.json(r, { status: r.ok ? 200 : 500 })
}
