import { createHash } from 'crypto'
import { nomeDoProdutoCheckout } from '@/lib/centralVendas/regras'

/**
 * Eventos da Meta (Pixel + Conversions API) — a parte pura.
 * O servidor manda InitiateCheckout (ao abrir o checkout) e Purchase (ao
 * confirmar o pagamento) com os dados do comprador em sha256, como a Meta
 * pede. O navegador manda o mesmo Purchase na tela de obrigado, com o MESMO
 * event_id: a Meta junta os dois (conta uma venda só).
 */

/** O que liga a visita ao anúncio: cookies do Pixel, IP, navegador e a página. */
export type Rastreio = {
  fbp?: string
  fbc?: string
  ip?: string
  ua?: string
  url?: string
}

export type NomeEventoMeta = 'InitiateCheckout' | 'Purchase'

export type ClienteMeta = {
  email?: string | null
  telefone?: string | null
  nome?: string | null
}

type Cabecalhos = { get(nome: string): string | null }

const limitar = (v: string | null | undefined, max: number) => {
  const s = (v ?? '').trim()
  return s && s.length <= max ? s : undefined
}

function lerCookie(cookies: string, nome: string): string | undefined {
  for (const parte of cookies.split(';')) {
    const [k, ...resto] = parte.trim().split('=')
    if (k === nome) {
      try {
        return decodeURIComponent(resto.join('='))
      } catch {
        return resto.join('=')
      }
    }
  }
  return undefined
}

/**
 * O rastreio de uma requisição do próprio site (o botão "Ir para o
 * pagamento"): os cookies _fbp/_fbc, o IP, o navegador e a página de onde
 * veio. Sem o cookie _fbc, monta um a partir do ?fbclid= da página.
 */
export function rastreioDosCabecalhos(h: Cabecalhos, agora: Date = new Date()): Rastreio {
  const cookies = h.get('cookie') ?? ''
  const url = limitar(h.get('referer'), 1000)
  let fbc = limitar(lerCookie(cookies, '_fbc'), 255)
  if (!fbc && url) {
    try {
      const fbclid = new URL(url).searchParams.get('fbclid')
      if (fbclid && fbclid.length <= 200) fbc = `fb.1.${agora.getTime()}.${fbclid}`
    } catch {
      // página sem URL válida: segue sem o fbc
    }
  }
  const r: Rastreio = {
    fbp: limitar(lerCookie(cookies, '_fbp'), 255),
    fbc,
    ip: limitar(h.get('x-forwarded-for')?.split(',')[0], 64) ?? limitar(h.get('x-real-ip'), 64),
    ua: limitar(h.get('user-agent'), 500),
    url,
  }
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v)) as Rastreio
}

export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex')

/** Telefone no formato da Meta: só dígitos, com o 55 do Brasil. */
export function telefoneMeta(v: string | null | undefined): string | undefined {
  const d = (v ?? '').replace(/\D/g, '')
  if (d.length === 10 || d.length === 11) return `55${d}`
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) return d
  return undefined
}

/** Nome no formato da Meta: minúsculo, sem acento e sem pontuação. */
export function nomeMeta(v: string | null | undefined): string | undefined {
  const s = (v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .trim()
  return s || undefined
}

/** user_data da Meta: dados do comprador em sha256 + o rastreio (que vai como está). */
export function dadosDoUsuario(c: ClienteMeta, r: Rastreio): Record<string, string | string[]> {
  const email = (c.email ?? '').trim().toLowerCase()
  const tel = telefoneMeta(c.telefone)
  const partes = (nomeMeta(c.nome) ?? '').split(/\s+/).filter(Boolean)
  const u: Record<string, string | string[]> = {}
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    u.em = [sha256(email)]
    u.external_id = [sha256(email)]
  }
  if (tel) u.ph = [sha256(tel)]
  if (partes.length) u.fn = [sha256(partes[0])]
  if (partes.length > 1) u.ln = [sha256(partes[partes.length - 1])]
  u.country = [sha256('br')]
  if (r.ip) u.client_ip_address = r.ip
  if (r.ua) u.client_user_agent = r.ua
  if (r.fbp) u.fbp = r.fbp
  if (r.fbc) u.fbc = r.fbc
  return u
}

/** O event_id comum ao servidor e ao navegador (a Meta deduplica por ele). */
export function idDoEvento(evento: NomeEventoMeta, vendaId: string): string {
  return `${evento === 'Purchase' ? 'compra' : 'checkout'}-${vendaId}`
}

/** Os dados do evento (custom_data), iguais no servidor e no navegador. */
export function dadosDaCompra(p: { valorCentavos: number; produto: string; conteudoId: string }) {
  return {
    value: Math.round(p.valorCentavos) / 100,
    currency: 'BRL',
    content_name: p.produto,
    content_ids: [p.conteudoId],
    content_type: 'product',
  }
}

/** Um evento pronto para a Conversions API. */
export function montarEventoMeta(p: {
  evento: NomeEventoMeta
  vendaId: string
  quando: Date
  valorCentavos: number
  produto: string
  conteudoId: string
  cliente: ClienteMeta
  rastreio: Rastreio
  urlPadrao: string
}) {
  return {
    event_name: p.evento,
    event_time: Math.floor(p.quando.getTime() / 1000),
    event_id: idDoEvento(p.evento, p.vendaId),
    action_source: 'website',
    event_source_url: p.rastreio.url ?? p.urlPadrao,
    user_data: dadosDoUsuario(p.cliente, p.rastreio),
    custom_data: dadosDaCompra(p),
  }
}

/** O id do produto nos eventos: o do checkout, e o avulso pelo endereço. */
export function conteudoDaVenda(produto: string, detalhes: unknown): string {
  const d = (detalhes && typeof detalhes === 'object' ? detalhes : {}) as Record<string, unknown>
  if (produto === 'avulso' && typeof d.slug === 'string' && d.slug) return `avulso-${d.slug}`
  if (produto === 'combo' && Array.isArray(d.itens) && d.itens.length) return `combo-${(d.itens as unknown[]).map(String).sort().join('-')}`
  return produto
}

/** O que o Purchase do navegador precisa (só de compra recente; null = não manda). */
export type CompraPixel = { valorCentavos: number; produto: string; conteudoId: string }

/** A venda (linha de tarefix.vendas) no formato dos eventos da Meta. */
export function compraDaVenda(v: { produto: string; valor_centavos?: number | null; pago_centavos?: number | null; detalhes?: unknown }): CompraPixel {
  return {
    valorCentavos: Number(v.pago_centavos ?? v.valor_centavos ?? 0),
    produto: nomeDoProdutoCheckout(v.produto, v.detalhes),
    conteudoId: conteudoDaVenda(v.produto, v.detalhes),
  }
}

/** Purchase do navegador: só de compra paga há menos de 48h e que não é simulação. */
export function compraParaPixel(
  v: { produto: string; pago_em?: string | null; valor_centavos?: number | null; pago_centavos?: number | null; detalhes?: unknown; simulado?: boolean | null },
  agora: Date = new Date()
): CompraPixel | null {
  if (v.simulado || !compraRecente(v.pago_em, agora)) return null
  return compraDaVenda(v)
}

/** Purchase só conta no navegador até 48h depois do pagamento (depois disso a Meta não junta mais). */
export function compraRecente(pagoEm: string | null | undefined, agora: Date = new Date()): boolean {
  if (!pagoEm) return false
  const t = new Date(pagoEm).getTime()
  return Number.isFinite(t) && agora.getTime() - t >= -60_000 && agora.getTime() - t < 48 * 3600_000
}
