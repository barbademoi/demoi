import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashDoIp, lerArquivoRaioX, marcarUso, podeUsar } from '@/lib/bm2/raioXServidor'

/**
 * BarberMeta · raio-x grátis, passo 1: lê UM arquivo (enviado cru, sem
 * base64) e devolve a forma compacta dele. A página guarda as partes e, no
 * fim, manda todas para /api/raio-x juntar. Nada do arquivo é gravado.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Uns 4,3 MB por arquivo (o corpo do pedido na Vercel vai até 4,5 MB). */
const MAX_BYTES = 4_400_000

function ipDo(request: Request): string {
  const encaminhado = request.headers.get('x-forwarded-for') ?? ''
  return encaminhado.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'sem-ip'
}

export async function POST(request: Request) {
  const tamanho = Number(request.headers.get('content-length') ?? 0)
  if (tamanho > MAX_BYTES) {
    return NextResponse.json({ error: 'O arquivo passa de 4 MB. Exporte em Excel ou CSV (fica bem menor), ou um mês por arquivo.' }, { status: 413 })
  }
  let nome = ''
  try {
    nome = decodeURIComponent(request.headers.get('x-nome-arquivo') ?? '').slice(0, 120)
  } catch {
    nome = ''
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const ipHash = hashDoIp(ipDo(request))
  if (!(await podeUsar(admin, ipHash, 'arquivo'))) {
    return NextResponse.json({ error: 'Você já leu muitos arquivos hoje. Amanhã libera de novo.' }, { status: 429 })
  }

  const buf = Buffer.from(await request.arrayBuffer())
  if (buf.length === 0) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
  if (buf.length > MAX_BYTES) {
    return NextResponse.json({ error: 'O arquivo passa de 4 MB. Exporte em Excel ou CSV (fica bem menor), ou um mês por arquivo.' }, { status: 413 })
  }

  const r = await lerArquivoRaioX(buf, nome)
  await marcarUso(admin, ipHash, r.ok, r.ok ? r.parte.nomes.length : null, 'arquivo').catch((e: unknown) => console.error('[raio-x] uso:', e))
  if (!r.ok) return NextResponse.json({ error: r.erro, whatsapp: !!r.whatsapp }, { status: 422 })
  return NextResponse.json({ parte: r.parte })
}
