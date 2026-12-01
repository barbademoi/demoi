import { ImageResponse } from 'next/og'
import type { NextRequest } from 'next/server'

/**
 * Imagem da notificação de VENDA (plano de vendas): o valor gigante, em verde
 * neon, para dar o "estalo" de dinheiro entrando. Vai no campo `image` da
 * notificação (aparece grande no Android/Chrome; no iPhone a notificação
 * mostra só o texto, e a comemoração aparece dentro do app).
 *
 * Só desenha o valor e o nome do serviço vindos da URL (sem consultar banco).
 */

export const runtime = 'nodejs'
export const preferredRegion = 'pdx1'

const NEON = '#39FF14'

/** Plus Jakarta Sans 800 (TTF) do Google Fonts, guardada em memória. */
let fonte: ArrayBuffer | null | undefined
async function carregarFonte(): Promise<ArrayBuffer | null> {
  if (fonte !== undefined) return fonte
  try {
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@800', { cache: 'force-cache' })).text()
    const url = css.match(/src:\s*url\((https:[^)]+)\)\s*format\('(?:truetype|opentype)'\)/)?.[1]
    fonte = url ? await (await fetch(url, { cache: 'force-cache' })).arrayBuffer() : null
  } catch {
    fonte = null
  }
  return fonte
}

const real = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const v = Number(q.get('v'))
  if (!Number.isFinite(v) || v <= 0 || v > 99999) return new Response('Valor inválido.', { status: 400 })
  const servico = (q.get('s') ?? '').replace(/[^A-Za-zÀ-ÿ0-9 +\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)
  const f = await carregarFonte()
  const familia = f ? 'Jakarta' : 'sans-serif'
  // estilo plataforma de vendas: só o serviço em cima e o valor gigante
  const legenda = servico || 'Venda aprovada'
  const texto = real(v)
  const tamanho = texto.length <= 4 ? 260 : texto.length === 5 ? 230 : 180

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(circle at 50% 45%, #0f3d10 0%, #07130a 45%, #05060c 100%)',
          color: '#ffffff',
          fontFamily: familia,
        }}
      >
        <div style={{ display: 'flex', fontSize: legenda.length > 22 ? 32 : 40, letterSpacing: legenda.length > 22 ? 3 : 6, color: '#b9ffb0', textTransform: 'uppercase' }}>{legenda}</div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            marginTop: 6,
            color: NEON,
            textShadow: '0 0 28px rgba(57,255,20,0.85), 0 0 70px rgba(57,255,20,0.45)',
          }}
        >
          <span style={{ fontSize: Math.round(tamanho * 0.4), marginTop: Math.round(tamanho * 0.15), marginRight: 14 }}>+R$</span>
          <span style={{ fontSize: tamanho, lineHeight: 1 }}>{texto}</span>
        </div>
      </div>
    ),
    {
      width: 1024,
      height: 512,
      fonts: f ? [{ name: 'Jakarta', data: f, weight: 800, style: 'normal' }] : undefined,
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
    },
  )
}
