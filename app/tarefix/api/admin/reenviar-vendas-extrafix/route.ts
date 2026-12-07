import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { avisarDonos, chavesVapid } from '@/lib/tarefix/push'
import { ICONE_EXTRAFIX } from '@/lib/tarefix/extrafix'
import { LANCAMENTO, dataHoraSP, reaisDeCentavos } from '@/lib/tarefix/extrafixLancamento'
import { rotuloMetodo } from '@/lib/tarefix/infinitepay'

/**
 * REENVIA AO ADMIN os avisos das vendas do Extrafix no preço de lançamento
 * (liberadas, sem teste e sem reembolso), da mais antiga para a mais nova (a
 * última fica no topo), com a data e a hora de cada uma, e no fim um resumo.
 * Mesma tag do aviso original: se ele ainda está na tela, é substituído.
 * Só manda para o celular (não cria aviso no painel).
 * Protegido pelo segredo de tarefix.push_config (cabeçalho x-tarefix-cron).
 */
export const preferredRegion = 'pdx1'
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

async function autorizado(req: Request) {
  const recebido = req.headers.get('x-tarefix-cron') ?? ''
  if (!recebido) return false
  const { segredo } = await chavesVapid()
  const a = Buffer.from(recebido)
  const b = Buffer.from(segredo)
  return a.length === b.length && timingSafeEqual(a, b)
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function tratar(req: Request) {
  if (!(await autorizado(req))) return NextResponse.json({ erro: 'não autorizado' }, { status: 401 })
  const db = createTarefixAdmin()

  const { data: admins } = await db.from('admins').select('user_id')
  const ids = (admins ?? []).map((a) => a.user_id as string)
  const { data: donos } = ids.length ? await db.from('donos').select('empresa_id').in('id', ids) : { data: [] }
  const empresaIds = Array.from(new Set((donos ?? []).map((d) => d.empresa_id as string)))
  const { data: empresas } = empresaIds.length ? await db.from('empresas').select('id, push_tipos').in('id', empresaIds) : { data: [] }
  if (!empresas?.length) return NextResponse.json({ erro: 'nenhum admin' }, { status: 404 })

  const { data: vendas, error } = await db
    .from('vendas')
    .select('id, empresa, valor_centavos, pago_metodo, pago_parcelas, criado_em')
    .eq('produto', 'extrafix')
    .eq('status', 'liberada')
    .eq('simulado', false)
    .eq('valor_centavos', LANCAMENTO.precoLancamentoCentavos)
    .order('criado_em', { ascending: true })
  if (error) return NextResponse.json({ erro: error.message }, { status: 500 })

  const url = '/admin/vendas/pagamentos#compras-extrafix'
  let total = 0
  for (const v of vendas ?? []) {
    total += v.valor_centavos as number
    const msg = {
      titulo: `✅ Extrafix vendido: ${v.empresa}`,
      corpo: `${reaisDeCentavos(v.valor_centavos as number)} · ${rotuloMetodo(v.pago_metodo as string | null, v.pago_parcelas as number | null)} · ${dataHoraSP(new Date(v.criado_em as string))}`,
      url,
      icone: ICONE_EXTRAFIX,
      tag: `extrafix-pago:${v.id}`,
    }
    for (const e of empresas) await avisarDonos(e, 'extra', msg)
    await pausa(1500)
  }

  const n = vendas?.length ?? 0
  if (n) {
    const resumo = {
      titulo: `Extrafix: ${n} ${n === 1 ? 'venda' : 'vendas'} a ${reaisDeCentavos(LANCAMENTO.precoLancamentoCentavos)}`,
      corpo: `Total: ${reaisDeCentavos(total)}. Sem contar teste nem reembolso.`,
      url,
      icone: ICONE_EXTRAFIX,
      tag: 'extrafix-vendas-resumo',
    }
    for (const e of empresas) await avisarDonos(e, 'extra', resumo)
  }
  return NextResponse.json({ ok: true, vendas: n, total })
}

export const GET = tratar
export const POST = tratar
