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
  /** Até 4 números em grade 2×2 (no lugar da lista de linhas). */
  grade?: { rotulo: string; valor: string }[]
  /** Barras (meses ou dias). A barra em destaque fica no ouro claro. */
  barras?: { titulo: string; itens: { rotulo: string; valor: number; destaque: boolean; texto?: string }[] } | null
  /** Pódio: 1º, 2º e 3º (o valor pode faltar). */
  podio?: { titulo: string; itens: { nome: string; valor: string | null }[] } | null
  /** Etiquetas (ex.: medalhas ganhas). */
  chips?: { titulo: string; itens: string[] } | null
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
  const temExtras = !!(c.grade?.length || c.barras?.itens.length || c.podio?.itens.length || c.chips?.itens.length)
  const cartao = { display: 'flex', flexDirection: 'column' as const, background: C.sup, borderRadius: 40, border: `2px solid ${C.borda}` }
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: C.fundo, color: C.texto, padding: temExtras ? '84px 72px' : '110px 84px', fontFamily: titulo }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 30, color: C.suave, fontWeight: 600 }}>{c.barbearia}</div>
          <div style={{ fontSize: temExtras ? 68 : 76, fontWeight: 800, lineHeight: 1.05, marginTop: 14 }}>{c.titulo}</div>
          <div style={{ fontSize: 36, color: C.ouroTexto, marginTop: 10, fontWeight: 600 }}>{c.subtitulo}</div>
        </div>

        <div style={{ ...cartao, marginTop: temExtras ? 40 : 90, padding: temExtras ? '42px 48px' : '64px 56px' }}>
          {c.legenda && <div style={{ fontSize: 30, color: C.suave }}>{c.legenda}</div>}
          <div style={{ fontSize: temExtras ? 110 : 132, fontWeight: 800, lineHeight: 1.05, marginTop: 6 }}>{c.grande}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 12, flexWrap: 'wrap' }}>
            {c.variacao && <div style={{ fontSize: 36, fontWeight: 600, color: c.variacao.sobe ? C.bom : C.alerta }}>{c.variacao.texto}</div>}
            {c.selo && <div style={{ fontSize: 32, fontWeight: 800, background: C.ouro, color: '#17120C', padding: '10px 26px', borderRadius: 999 }}>{c.selo}</div>}
          </div>
        </div>

        {c.grade && c.grade.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginTop: 24 }}>
            {c.grade.slice(0, 4).map((g) => (
              <div key={g.rotulo} style={{ ...cartao, width: 458, padding: '26px 30px', borderRadius: 32 }}>
                <div style={{ fontSize: 27, color: C.suave }}>{g.rotulo}</div>
                <div style={{ fontSize: 44, fontWeight: 800, marginTop: 4 }}>{g.valor}</div>
              </div>
            ))}
          </div>
        )}

        {c.barras && c.barras.itens.length > 0 && (() => {
          const max = Math.max(1, ...c.barras.itens.map((b) => b.valor))
          const muitos = c.barras.itens.length > 8
          return (
            <div style={{ ...cartao, marginTop: 24, padding: '30px 36px' }}>
              <div style={{ fontSize: 29, color: C.suave }}>{c.barras.titulo}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: muitos ? 10 : 18, height: 210, marginTop: 14 }}>
                {c.barras.itens.map((b, i) => (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', flex: 1, height: '100%' }}>
                    {!muitos && <div style={{ fontSize: 22, color: b.destaque ? C.texto : C.suave, fontWeight: b.destaque ? 800 : 600, marginBottom: 6 }}>{b.texto ?? ''}</div>}
                    <div style={{ width: '100%', height: b.valor > 0 ? Math.max(8, Math.round((b.valor / max) * (muitos ? 160 : 130))) : 4, background: b.destaque ? C.ouro : '#8A6612', borderRadius: '10px 10px 0 0' }} />
                    <div style={{ fontSize: muitos ? 20 : 23, color: b.destaque ? C.texto : C.suave, marginTop: 8 }}>{b.rotulo}</div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {c.podio && c.podio.itens.length > 0 && (() => {
          const ordem = [c.podio.itens[1], c.podio.itens[0], c.podio.itens[2]]
          const alturas = [110, 150, 80]
          return (
            <div style={{ ...cartao, marginTop: 24, padding: '30px 36px' }}>
              <div style={{ fontSize: 29, color: C.suave }}>{c.podio.titulo}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, marginTop: 16 }}>
                {ordem.map((x, i) => (
                  <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
                    {x && (
                      <>
                        <div style={{ width: i === 1 ? 92 : 78, height: i === 1 ? 92 : 78, borderRadius: 999, background: i === 1 ? C.ouro : C.sup2, color: i === 1 ? '#17120C' : C.texto, border: `3px solid ${i === 1 ? C.ouro : C.borda}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: i === 1 ? 40 : 34, fontWeight: 800 }}>
                          {iniciais(x.nome)}
                        </div>
                        <div style={{ fontSize: 32, fontWeight: 800, marginTop: 10, maxWidth: 280, textAlign: 'center' }}>{x.nome}</div>
                        {x.valor && <div style={{ fontSize: 26, color: C.suave, marginTop: 2 }}>{x.valor}</div>}
                        <div style={{ width: '100%', height: alturas[i], marginTop: 10, borderRadius: '18px 18px 0 0', background: i === 1 ? 'rgba(240,180,41,0.28)' : C.sup2, display: 'flex', justifyContent: 'center', paddingTop: 12, fontSize: 40, fontWeight: 800, color: i === 1 ? C.ouroTexto : C.suave }}>
                          {i === 1 ? '1º' : i === 0 ? '2º' : '3º'}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {c.chips && c.chips.itens.length > 0 && (
          <div style={{ ...cartao, marginTop: 24, padding: '30px 36px' }}>
            <div style={{ fontSize: 29, color: C.suave }}>{c.chips.titulo}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 16 }}>
              {c.chips.itens.slice(0, 6).map((t) => (
                <div key={t} style={{ fontSize: 30, fontWeight: 800, background: 'rgba(240,180,41,0.16)', color: C.ouroTexto, padding: '12px 24px', borderRadius: 999 }}>{t}</div>
              ))}
            </div>
          </div>
        )}

        {!temExtras && (
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 48 }}>
            {c.linhas.slice(0, 6).map((l) => (
              <div key={l.rotulo} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '26px 8px', borderBottom: `2px solid ${C.borda}` }}>
                <div style={{ fontSize: 36, color: C.suave, maxWidth: 520 }}>{l.rotulo}</div>
                <div style={{ fontSize: 40, fontWeight: 800, maxWidth: 420, textAlign: 'right' }}>{l.valor}</div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, fontSize: 30, color: C.suave }}>
          <div style={{ width: 22, height: 22, borderRadius: 999, background: C.ouro }} />
          BarberMeta
        </div>
      </div>
    ),
    { width: 1080, height: 1920, fonts: fonts.length ? fonts : undefined, headers: { 'Cache-Control': 'private, max-age=300' } },
  )
}

function iniciais(nome: string): string {
  const p = nome.trim().split(/\s+/).filter(Boolean)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?'
}
