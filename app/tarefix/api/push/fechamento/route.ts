import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { chavesVapid } from '@/lib/tarefix/push'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { enviarFechamentoVendas } from '@/lib/tarefix/fechamentoVendas'

// perto do banco (Supabase em us-west-2), como o resto do Tarefix
export const preferredRegion = 'pdx1'
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/**
 * Manda AGORA o fechamento do Extrafix de uma empresa (?empresa=<id>), fora
 * do horário das 20h. Mesmo segredo do agendador (cabeçalho x-tarefix-cron).
 */
async function autorizado(req: Request) {
  const recebido = req.headers.get('x-tarefix-cron') ?? ''
  if (!recebido) return false
  const { segredo } = await chavesVapid()
  const a = Buffer.from(recebido)
  const b = Buffer.from(segredo)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function tratar(req: Request) {
  if (!(await autorizado(req))) return NextResponse.json({ erro: 'não autorizado' }, { status: 401 })
  const id = new URL(req.url).searchParams.get('empresa')
  if (!id) return NextResponse.json({ erro: 'informe ?empresa=' }, { status: 400 })
  const db = createTarefixAdmin()
  const { data: empresa } = await db.from('empresas').select('*').eq('id', id).maybeSingle()
  if (!empresa) return NextResponse.json({ erro: 'empresa não encontrada' }, { status: 404 })
  return NextResponse.json(await enviarFechamentoVendas(empresa, { forcar: true }, db))
}

export const GET = tratar
export const POST = tratar
