import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashDoIp, lerRaioX, marcarUso, podeUsar, type ResultadoRaioX } from '@/lib/bm2/raioXServidor'

/**
 * BarberMeta · raio-x grátis (página /raio-x, sem login).
 *
 * Recebe o relatório do sistema de gestão em base64, lê SEM IA e devolve os
 * números. Nada do arquivo é gravado; fica só a marca de uso para o limite
 * por endereço de rede (bm2_raiox_uso).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Uns 3,2 MB de arquivo (o corpo do pedido na Vercel vai até 4,5 MB). */
const MAX_BASE64 = 4_400_000

function ipDo(request: Request): string {
  const encaminhado = request.headers.get('x-forwarded-for') ?? ''
  return encaminhado.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'sem-ip'
}

export async function POST(request: Request) {
  let corpo: { arquivo?: { base64?: string } }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  const b64 = String(corpo.arquivo?.base64 ?? '').replace(/^data:[^,]+,/, '')
  if (!b64) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
  if (b64.length > MAX_BASE64) {
    return NextResponse.json({ error: 'O arquivo passa de 3 MB. Exporte em Excel ou CSV (fica bem menor), ou um período menor.' }, { status: 413 })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const ipHash = hashDoIp(ipDo(request))
  if (!(await podeUsar(admin, ipHash))) {
    return NextResponse.json({ error: 'Você já fez vários raio-x hoje. Amanhã libera de novo.' }, { status: 429 })
  }

  let r: ResultadoRaioX
  try {
    r = await lerRaioX(Buffer.from(b64, 'base64'))
  } catch (e) {
    console.error('[raio-x]', e)
    r = { ok: false, erro: 'Não deu para ler este arquivo. Tente exportar de novo, em Excel ou CSV.', whatsapp: true }
  }
  await marcarUso(admin, ipHash, r.ok, r.ok ? r.raio.barbeiros.length : null).catch((e: unknown) => console.error('[raio-x] uso:', e))
  if (!r.ok) return NextResponse.json({ error: r.erro, whatsapp: !!r.whatsapp }, { status: 422 })
  return NextResponse.json({ raio: r.raio })
}
