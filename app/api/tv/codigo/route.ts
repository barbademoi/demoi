import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import QRCode from 'qrcode'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  novoCodigoTv, novaChaveTv, hashChaveTv, normalizarCodigoTv, chaveTvValida,
  codigoExpirado, VALIDADE_CODIGO_MS,
} from '@/lib/bm2/tvCodigo'

/**
 * BarberMeta 2.0 · a TV pede um código e depois pergunta se já foi conectada.
 * Sem login (é a TV). POST { acao: 'criar' } → { codigo, chave, validadeMs }.
 * POST { acao: 'ver', codigo, chave } → { estado: 'esperando' | 'expirado' | 'conectado', token? }.
 * A chave vai no corpo, nunca no endereço (não aparece em log).
 */
export const dynamic = 'force-dynamic'
export const preferredRegion = 'pdx1'

const MAX_ABERTOS = 300

export async function POST(request: Request) {
  let corpo: { acao?: string; codigo?: string; chave?: string }
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()

  if (corpo.acao === 'criar') {
    const limite = new Date(Date.now() - VALIDADE_CODIGO_MS).toISOString()
    // Faxina: códigos vencidos saem a cada pedido novo.
    await admin.from('bm2_tv_pareamento').delete().lt('criado_em', limite)
    const { count } = await admin.from('bm2_tv_pareamento').select('codigo', { count: 'exact', head: true })
    if ((count ?? 0) >= MAX_ABERTOS) {
      return NextResponse.json({ error: 'Muitos códigos abertos agora. Tente em alguns minutos.' }, { status: 429 })
    }
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const codigo = novoCodigoTv()
      const chave = novaChaveTv()
      const { error } = await admin.from('bm2_tv_pareamento').insert({ codigo, chave_hash: hashChaveTv(chave), criado_em: new Date().toISOString() })
      if (!error) {
        const destino = `${new URL(request.url).origin}/v2/mais?tv=${codigo}#tv`
        const qr = await QRCode.toDataURL(destino, { margin: 1, width: 360, errorCorrectionLevel: 'M' }).catch(() => null)
        return NextResponse.json({ codigo, chave, validadeMs: VALIDADE_CODIGO_MS, qr })
      }
      if (error.code !== '23505') break
    }
    return NextResponse.json({ error: 'Não deu para criar o código. Recarregue a página.' }, { status: 500 })
  }

  if (corpo.acao === 'ver') {
    const codigo = normalizarCodigoTv(corpo.codigo ?? '')
    const chave = String(corpo.chave ?? '')
    if (!codigo || !chaveTvValida(chave)) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
    const { data: linha } = await admin
      .from('bm2_tv_pareamento')
      .select('codigo, chave_hash, barbearia_id, criado_em')
      .eq('codigo', codigo)
      .maybeSingle()
    if (!linha || !mesmaChave(linha.chave_hash, hashChaveTv(chave))) {
      return NextResponse.json({ estado: 'expirado' })
    }
    if (!linha.barbearia_id) {
      if (codigoExpirado(linha.criado_em)) {
        await admin.from('bm2_tv_pareamento').delete().eq('codigo', codigo)
        return NextResponse.json({ estado: 'expirado' })
      }
      return NextResponse.json({ estado: 'esperando' })
    }
    const { data: cfg } = await admin
      .from('bm2_barbearias')
      .select('tv_token')
      .eq('barbearia_id', linha.barbearia_id)
      .maybeSingle()
    await admin.from('bm2_tv_pareamento').delete().eq('codigo', codigo)
    if (!cfg?.tv_token) return NextResponse.json({ estado: 'expirado' })
    return NextResponse.json({ estado: 'conectado', token: cfg.tv_token })
  }

  return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
}

function mesmaChave(a: string, b: string): boolean {
  const x = Buffer.from(String(a ?? ''))
  const y = Buffer.from(String(b ?? ''))
  return x.length === y.length && timingSafeEqual(x, y)
}
