/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Imagem 1080×1920 da Retrospectiva (stories). Feita com o next/og, sem
 * navegador. A fonte de título (Bricolage, OFL) vem de public/fontes; se não
 * achar, cai na fonte padrão do next/og.
 */
export interface CartaoRetro {
  barbearia: string
  titulo: string
  subtitulo: string
  grande: string
  legenda: string | null
  variacao: { texto: string; sobe: boolean } | null
  linhas: { rotulo: string; valor: string }[]
  selo: string | null
}

const cache: Record<string, ArrayBuffer | null> = {}
async function fonte(peso: 800 | 600, origem: string): Promise<ArrayBuffer | null> {
  const k = String(peso)
  if (k in cache) return cache[k]
  const nome = `bricolage-${peso}.ttf`
  try {
    const b = await readFile(path.join(process.cwd(), 'public', 'fontes', nome))
    cache[k] = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
  } catch {
    try {
      const r = await fetch(new URL(`/fontes/${nome}`, origem), { cache: 'force-cache', signal: AbortSignal.timeout(4000) })
      cache[k] = r.ok ? await r.arrayBuffer() : null
    } catch {
      cache[k] = null
    }
  }
  return cache[k]
}

const C = {
  fundo: '#0E0C09', sup: '#17140F', sup2: '#201B15', borda: '#2C251C',
  texto: '#F6EFE3', suave: '#B5AA98', ouro: '#F0B429', ouroTexto: '#FFCF66', bom: '#6FD39A', alerta: '#F3A266',
}

export async function respostaImagemRetro(c: CartaoRetro, origem: string): Promise<ImageResponse> {
  const [f8, f6] = await Promise.all([fonte(800, origem), fonte(600, origem)])
  const titulo = f8 ? 'Bricolage' : undefined
  const fonts = [
    ...(f8 ? [{ name: 'Bricolage', data: f8, weight: 800 as const, style: 'normal' as const }] : []),
    ...(f6 ? [{ name: 'Bricolage', data: f6, weight: 600 as const, style: 'normal' as const }] : []),
  ]
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: C.fundo, color: C.texto, padding: '110px 84px', fontFamily: titulo }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 34, color: C.suave, fontWeight: 600 }}>{c.barbearia}</div>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, marginTop: 18 }}>{c.titulo}</div>
          <div style={{ fontSize: 38, color: C.ouroTexto, marginTop: 14, fontWeight: 600 }}>{c.subtitulo}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 90, padding: '64px 56px', background: C.sup, borderRadius: 48, border: `2px solid ${C.borda}` }}>
          {c.legenda && <div style={{ fontSize: 34, color: C.suave }}>{c.legenda}</div>}
          <div style={{ fontSize: 132, fontWeight: 800, lineHeight: 1.05, marginTop: 8 }}>{c.grande}</div>
          {c.variacao && (
            <div style={{ fontSize: 40, fontWeight: 600, marginTop: 14, color: c.variacao.sobe ? C.bom : C.alerta }}>{c.variacao.texto}</div>
          )}
          {c.selo && (
            <div style={{ display: 'flex', marginTop: 34 }}>
              <div style={{ fontSize: 36, fontWeight: 800, background: C.ouro, color: '#17120C', padding: '14px 30px', borderRadius: 999 }}>{c.selo}</div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 48 }}>
          {c.linhas.slice(0, 6).map((l) => (
            <div key={l.rotulo} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '26px 8px', borderBottom: `2px solid ${C.borda}` }}>
              <div style={{ fontSize: 36, color: C.suave, maxWidth: 520 }}>{l.rotulo}</div>
              <div style={{ fontSize: 40, fontWeight: 800, maxWidth: 420, textAlign: 'right' }}>{l.valor}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, fontSize: 32, color: C.suave }}>
          <div style={{ width: 22, height: 22, borderRadius: 999, background: C.ouro }} />
          BarberMeta
        </div>
      </div>
    ),
    { width: 1080, height: 1920, fonts: fonts.length ? fonts : undefined, headers: { 'Cache-Control': 'private, max-age=300' } },
  )
}
