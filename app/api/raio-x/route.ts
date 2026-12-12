import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashDoIp, juntarPartes, lerVariosRaioX, marcarUso, podeUsar, validarPartes, MAX_ARQUIVOS, MAX_LINHAS, type ResultadoRaioX } from '@/lib/bm2/raioXServidor'

/**
 * BarberMeta · raio-x grátis (página /raio-x, sem login).
 *
 * Passo 2: recebe as partes já lidas em /api/raio-x/arquivo (uma por
 * arquivo, ex.: 3 meses) e devolve os números juntos, com a média por mês.
 * Ainda aceita os arquivos em base64 num pedido só (até uns 3 MB somando),
 * o jeito antigo. Nada do arquivo é gravado; fica só a marca de uso para o limite
 * por endereço de rede (bm2_raiox_uso).
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

/** Uns 3,2 MB de arquivo, somando todos (o corpo do pedido na Vercel vai até 4,5 MB). */
const MAX_BASE64 = 4_400_000

function ipDo(request: Request): string {
  const encaminhado = request.headers.get('x-forwarded-for') ?? ''
  return encaminhado.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'sem-ip'
}

export async function POST(request: Request) {
  let corpo: { partes?: unknown; arquivo?: { base64?: string; nome?: string }; arquivos?: { base64?: string; nome?: string }[] }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()
  const ipHash = hashDoIp(ipDo(request))

  if (corpo.partes !== undefined) {
    const nLinhas = Array.isArray(corpo.partes)
      ? (corpo.partes as { linhas?: unknown }[]).reduce((n, p) => n + (Array.isArray(p?.linhas) ? p.linhas.length : 0), 0)
      : 0
    if (nLinhas > MAX_LINHAS) {
      return NextResponse.json({ error: 'São atendimentos demais para juntar de uma vez. Suba 2 meses por vez.' }, { status: 413 })
    }
    const partes = validarPartes(corpo.partes)
    if (!partes) return NextResponse.json({ error: 'Os arquivos lidos vieram incompletos. Tente de novo.' }, { status: 400 })
    if (!(await podeUsar(admin, ipHash))) {
      return NextResponse.json({ error: 'Você já fez vários raio-x hoje. Amanhã libera de novo.' }, { status: 429 })
    }
    let r: ResultadoRaioX
    try {
      r = juntarPartes(partes)
    } catch (e) {
      console.error('[raio-x] juntar:', e)
      r = { ok: false, erro: 'Não deu para juntar os relatórios. Tente de novo.', whatsapp: true }
    }
    await marcarUso(admin, ipHash, r.ok, r.ok ? r.raio.barbeiros.length : null).catch((e: unknown) => console.error('[raio-x] uso:', e))
    if (!r.ok) return NextResponse.json({ error: r.erro, whatsapp: !!r.whatsapp }, { status: 422 })
    return NextResponse.json({ raio: r.raio, avisos: r.avisos ?? [] })
  }

  const lista = (Array.isArray(corpo.arquivos) ? corpo.arquivos : corpo.arquivo ? [corpo.arquivo] : [])
    .map((a) => ({ nome: String(a?.nome ?? '').slice(0, 120), b64: String(a?.base64 ?? '').replace(/^data:[^,]+,/, '') }))
    .filter((a) => a.b64)
  if (lista.length === 0) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
  if (lista.length > MAX_ARQUIVOS) {
    return NextResponse.json({ error: `Suba até ${MAX_ARQUIVOS} relatórios de uma vez.` }, { status: 400 })
  }
  if (lista.reduce((s, a) => s + a.b64.length, 0) > MAX_BASE64) {
    return NextResponse.json({ error: 'Os arquivos passam de 3 MB juntos. Exporte em Excel ou CSV (fica bem menor), ou menos meses.' }, { status: 413 })
  }

  if (!(await podeUsar(admin, ipHash))) {
    return NextResponse.json({ error: 'Você já fez vários raio-x hoje. Amanhã libera de novo.' }, { status: 429 })
  }

  let r: ResultadoRaioX
  try {
    r = await lerVariosRaioX(lista.map((a) => ({ nome: a.nome, buf: Buffer.from(a.b64, 'base64') })))
  } catch (e) {
    console.error('[raio-x]', e)
    r = { ok: false, erro: 'Não deu para ler este arquivo. Tente exportar de novo, em Excel ou CSV.', whatsapp: true }
  }
  await marcarUso(admin, ipHash, r.ok, r.ok ? r.raio.barbeiros.length : null).catch((e: unknown) => console.error('[raio-x] uso:', e))
  if (!r.ok) return NextResponse.json({ error: r.erro, whatsapp: !!r.whatsapp }, { status: 422 })
  return NextResponse.json({ raio: r.raio, avisos: r.avisos ?? [] })
}
