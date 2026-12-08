/**
 * Demôi Fire · aba Links (regras puras, sem banco).
 *
 * Um link curto barbermeta.com.br/l/<codigo> conta o clique e leva ao destino.
 * O código fica num cookie por 30 dias: a venda do checkout próprio feita
 * nesse tempo leva o código junto (vendas.link). Na Hotmart o código vai no
 * parâmetro src/sck do link de pagamento e volta no webhook.
 */

import {
  chavesDaSerie, dataCurtaSP, diaSP, meiaNoiteSP, mesCurto, somarDias,
  type VendaCentral,
} from './regras'

export const CODIGO_RE = /^[a-z0-9][a-z0-9-]{1,39}$/
/** O cookie com o código do último link clicado (vale 30 dias). */
export const COOKIE_LINK = 'dm_link'
/** O cookie que diz se é a mesma pessoa clicando de novo (vale 1 ano). */
export const COOKIE_VISITANTE = 'dm_vis'
export const DIAS_COOKIE_LINK = 30
/** O endereço curto que vai na bio e nos posts (o www abre o mesmo caminho). */
// com www: o endereço sem www depende do DNS do domínio raiz e não abriu em todo celular
export const DOMINIO_CURTO = 'www.barbermeta.com.br'

export function linkCurto(codigo: string, comProtocolo = false): string {
  return `${comProtocolo ? 'https://' : ''}${DOMINIO_CURTO}/l/${codigo}`
}

/** O destino em poucas palavras: o nome do atalho, ou o endereço sem https. */
export function rotuloDestino(destino: string): string {
  const atalho = DESTINOS.find((d) => d.destino === destino)
  if (atalho) return atalho.rotulo
  if (destino.startsWith('/')) return `${DOMINIO_CURTO}${destino}`
  try {
    const u = new URL(destino)
    if (ehHotmart(u.hostname)) return `Hotmart · ${u.hostname}${u.pathname === '/' ? '' : u.pathname}`
    return `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`
  } catch {
    return destino
  }
}

export interface Link {
  id: string
  codigo: string
  nome: string
  destino: string
  canal: string | null
  ativo: boolean
  criado_em: string
}

export interface CliqueDia {
  link_id: string
  dia: string
  cliques: number
  visitantes: number
}

export interface TotalLink {
  link_id: string
  cliques: number
  visitantes: number
  celular: number
}

/** Os destinos de sempre, para não digitar. */
export const DESTINOS: { destino: string; rotulo: string }[] = [
  { destino: '/extrafix/comprar', rotulo: 'Extrafix · página de venda' },
  { destino: '/extra', rotulo: 'Extrafix · calculadora' },
  { destino: '/tarefix/comprar', rotulo: 'Tarefix · compra' },
  { destino: '/comprar', rotulo: 'BarberMeta · compra' },
  { destino: '/comprar/plus', rotulo: 'BarberMeta Plus' },
  { destino: '/comprar/apps', rotulo: 'Loja de apps (combos)' },
]

/** As páginas de venda dos apps (aba Links): logo, endereço para copiar e "Rastrear" (vira link curto). */
export type AppDaPagina = 'barbermeta' | 'tarefix' | 'extrafix' | 'brindoleta' | 'loja' | 'avulso'
export interface PaginaVenda { app: AppDaPagina; nome: string; detalhe: string; caminho: string; /** nome do link curto ao rastrear, quando o nome do app se repete */ curto?: string }

export const PAGINAS_VENDA: PaginaVenda[] = [
  { app: 'extrafix', nome: 'Extrafix', detalhe: 'Página de venda', caminho: '/extrafix/comprar' },
  { app: 'extrafix', nome: 'Extrafix', detalhe: 'Calculadora com vídeo', caminho: '/extra', curto: 'Extrafix calculadora' },
  { app: 'tarefix', nome: 'Tarefix', detalhe: 'Página de venda', caminho: '/tarefix/comprar' },
  { app: 'barbermeta', nome: 'BarberMeta', detalhe: 'Página de venda', caminho: '/comprar' },
  { app: 'barbermeta', nome: 'BarberMeta Plus', detalhe: 'Upgrade de quem já é cliente', caminho: '/comprar/plus' },
  { app: 'brindoleta', nome: 'Brindoleta', detalhe: 'Para clientes, na loja de apps', caminho: '/comprar/apps?apps=brindoleta' },
  { app: 'loja', nome: 'Loja de apps', detalhe: 'Combos para quem já é cliente', caminho: '/comprar/apps' },
]

/** As páginas fixas + os produtos avulsos com checkout ligado (consultoria, mentoria...). */
export function paginasDeVenda(avulsos: { slug: string; nome: string; ativo: boolean; checkout: boolean }[]): PaginaVenda[] {
  const extras = avulsos
    .filter((a) => a.ativo && a.checkout && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.slug))
    .map((a): PaginaVenda => ({ app: 'avulso', nome: a.nome, detalhe: 'Produto avulso', caminho: `/comprar/p/${a.slug}` }))
  return [...PAGINAS_VENDA, ...extras]
}

/** "barbermeta.com.br/extrafix/comprar" (para mostrar) ou com https:// (para copiar). */
export function enderecoDaPagina(caminho: string, comProtocolo = false): string {
  return `${comProtocolo ? 'https://' : ''}${DOMINIO_CURTO}${caminho}`
}

export const CANAIS_LINK = ['Instagram', 'WhatsApp', 'Anúncio', 'YouTube', 'E-mail', 'Grupo', 'Outro'] as const

/** "Bio do Instagram" → "bio-do-instagram" */
export function slugCodigo(texto: string): string {
  const s = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  return s
}

export type DadosLink = { nome: string; codigo: string; destino: string; canal: string | null }

/** Confere o que veio do formulário. Destino: um caminho do site (/...) ou um endereço https. */
export function validarLink(d: { nome?: unknown; codigo?: unknown; destino?: unknown; canal?: unknown }): { ok: true; dados: DadosLink } | { ok: false; erro: string } {
  const nome = String(d.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!nome) return { ok: false, erro: 'Dê um nome ao link.' }
  const codigo = slugCodigo(String(d.codigo ?? '') || nome)
  if (!CODIGO_RE.test(codigo)) return { ok: false, erro: 'O código precisa de 2 a 40 letras, números ou traços.' }
  const destino = String(d.destino ?? '').trim()
  if (!destino) return { ok: false, erro: 'Escolha para onde o link leva.' }
  if (destino.length > 1000) return { ok: false, erro: 'Endereço longo demais.' }
  if (destino.startsWith('/')) {
    if (destino.startsWith('//') || destino.startsWith('/\\')) return { ok: false, erro: 'Confira o endereço.' }
    if (destino === '/l' || destino.startsWith('/l/')) return { ok: false, erro: 'O link não pode levar para outro link curto.' }
  } else {
    let u: URL
    try {
      u = new URL(destino)
    } catch {
      return { ok: false, erro: 'Use um endereço que comece com https:// ou com / (página do site).' }
    }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, erro: 'Use um endereço que comece com https://.' }
  }
  const canal = String(d.canal ?? '').trim().slice(0, 40) || null
  return { ok: true, dados: { nome, codigo, destino, canal } }
}

export function ehHotmart(host: string): boolean {
  const h = host.toLowerCase()
  return h === 'hotmart.com' || h.endsWith('.hotmart.com')
}

/**
 * Para onde o clique vai. Página do site: ganha ?o=<codigo> (a origem do
 * pedido, caso o cookie não chegue). Hotmart: ganha src e sck (voltam no
 * webhook). Outros endereços seguem como estão.
 */
export function montarDestino(destino: string, codigo: string, base: string): string {
  let u: URL
  try {
    u = new URL(destino, base)
  } catch {
    return base
  }
  const doSite = destino.startsWith('/')
  if (doSite) {
    if (!u.searchParams.has('o')) u.searchParams.set('o', codigo)
  } else if (ehHotmart(u.hostname)) {
    if (!u.searchParams.has('src')) u.searchParams.set('src', codigo)
    if (!u.searchParams.has('sck')) u.searchParams.set('sck', codigo)
  }
  return u.toString()
}

/** A prévia que o WhatsApp, o Instagram e o Google abrem sozinhos não é clique de gente. */
const ROBO = /bot\b|bot\/|crawler|spider|preview|facebookexternalhit|facebookcatalog|whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|embedly|skypeuripreview|bingpreview|headlesschrome|curl\/|wget\/|python-requests|go-http-client|okhttp|axios\//i

export function ehRobo(ua: string | null | undefined): boolean {
  if (!ua) return true
  return ROBO.test(ua)
}

export function dispositivo(ua: string | null | undefined): 'celular' | 'computador' {
  return /mobi|android|iphone|ipad|ipod/i.test(ua ?? '') ? 'celular' : 'computador'
}

/** O código do link guardado no cookie (ou null, se não vale). */
export function codigoValido(v: string | null | undefined): string | null {
  const c = String(v ?? '').trim().toLowerCase()
  return CODIGO_RE.test(c) ? c : null
}

/** O link da venda: o que foi gravado nela ou, sem ele, a origem (?o=) quando é o código de um link. */
export function linkDaVenda(v: Pick<VendaCentral, 'link' | 'origem'>, codigos: Set<string>): string | null {
  const gravado = codigoValido(v.link)
  if (gravado && codigos.has(gravado)) return gravado
  const origem = codigoValido(v.origem)
  if (origem && codigos.has(origem)) return origem
  return null
}

// ── Resumo da aba ──────────────────────────────────────────────────────────

export interface PontoCliques {
  chave: string
  rotulo: string
  cliques: number
  visitantes: number
}

export interface LinhaLink {
  link: Link
  cliques: number
  visitantes: number
  /** % dos cliques vindos do celular */
  celularPct: number | null
  vendas: number
  centavos: number
  /** vendas ÷ visitantes, em % (null sem visitante) */
  conversao: number | null
  /** cliques por ponto da série (a minilinha da linha) */
  serie: number[]
}

export interface ResumoLinks {
  granularidade: 'dia' | 'mes'
  serie: PontoCliques[]
  linhas: LinhaLink[]
  total: { cliques: number; visitantes: number; vendas: number; centavos: number; conversao: number | null }
  anterior: { cliques: number } | null
  /** vendas pagas do período que não vieram de link nenhum */
  semLink: { vendas: number; centavos: number }
}

function pct(a: number, b: number): number | null {
  return b > 0 ? Math.round((a / b) * 1000) / 10 : null
}

/**
 * Junta os links, os cliques (por dia e totais do período) e as vendas pagas
 * do período. A série vai do início do período (ou do primeiro link, em
 * "Tudo") até hoje; por dia até 62 dias, depois por mês.
 */
export function resumirLinks(
  links: Link[],
  totais: TotalLink[],
  porDia: CliqueDia[],
  vendas: VendaCentral[],
  intervalo: { inicio: Date | null; fim: Date },
  agora: Date,
  anteriorCliques: number | null = null,
): ResumoLinks {
  const codigos = new Set(links.map((l) => l.codigo))

  const primeiro = links.reduce<string | null>((m, l) => (m === null || l.criado_em < m ? l.criado_em : m), null)
  const primeiroClique = porDia.reduce<string | null>((m, c) => (m === null || c.dia < m ? c.dia : m), null)
  const iniDia = intervalo.inicio
    ? diaSP(intervalo.inicio)
    : [primeiro ? diaSP(new Date(primeiro)) : null, primeiroClique].filter((x): x is string => !!x).sort()[0] ?? diaSP(agora)
  const iniSerie = meiaNoiteSP(iniDia)
  const fimSerie = new Date(Math.max(iniSerie.getTime() + 1, Math.min(intervalo.fim.getTime(), meiaNoiteSP(somarDias(diaSP(agora), 1)).getTime())))
  const dias = (fimSerie.getTime() - iniSerie.getTime()) / 86_400_000
  const granularidade: 'dia' | 'mes' = dias <= 62 ? 'dia' : 'mes'
  const chaves = chavesDaSerie(iniSerie, fimSerie, granularidade)
  const indice = new Map(chaves.map((c, i) => [c, i]))
  const serie: PontoCliques[] = chaves.map((c) => ({ chave: c, rotulo: granularidade === 'dia' ? dataCurtaSP(c) : mesCurto(c), cliques: 0, visitantes: 0 }))
  const seriePorLink = new Map<string, number[]>()
  for (const c of porDia) {
    const i = indice.get(granularidade === 'dia' ? c.dia : c.dia.slice(0, 7))
    if (i === undefined) continue
    serie[i].cliques += c.cliques
    // visitantes no mês: soma dos dias (aproximado; o total do período é exato)
    serie[i].visitantes += c.visitantes
    let s = seriePorLink.get(c.link_id)
    if (!s) {
      s = chaves.map(() => 0)
      seriePorLink.set(c.link_id, s)
    }
    s[i] += c.cliques
  }

  const pagas = vendas.filter((v) => {
    if (v.status !== 'pago') return false
    const t = new Date(v.data).getTime()
    return (!intervalo.inicio || t >= intervalo.inicio.getTime()) && t < intervalo.fim.getTime()
  })
  const vendasPorLink = new Map<string, { vendas: number; centavos: number }>()
  const semLink = { vendas: 0, centavos: 0 }
  for (const v of pagas) {
    const c = linkDaVenda(v, codigos)
    if (!c) {
      semLink.vendas++
      semLink.centavos += v.valorCentavos
      continue
    }
    const g = vendasPorLink.get(c) ?? { vendas: 0, centavos: 0 }
    g.vendas++
    g.centavos += v.valorCentavos
    vendasPorLink.set(c, g)
  }

  const totalPorId = new Map(totais.map((t) => [t.link_id, t]))
  const linhas: LinhaLink[] = links.map((link) => {
    const t = totalPorId.get(link.id)
    const v = vendasPorLink.get(link.codigo) ?? { vendas: 0, centavos: 0 }
    const cliques = t?.cliques ?? 0
    const visitantes = t?.visitantes ?? 0
    return {
      link,
      cliques,
      visitantes,
      celularPct: cliques ? Math.round(((t?.celular ?? 0) / cliques) * 100) : null,
      vendas: v.vendas,
      centavos: v.centavos,
      conversao: pct(v.vendas, visitantes),
      serie: seriePorLink.get(link.id) ?? chaves.map(() => 0),
    }
  })
  // ativos primeiro; dentro deles, quem trouxe mais dinheiro e mais cliques
  linhas.sort((a, b) => Number(b.link.ativo) - Number(a.link.ativo) || b.centavos - a.centavos || b.cliques - a.cliques || a.link.nome.localeCompare(b.link.nome))

  const total = linhas.reduce(
    (s, l) => ({ cliques: s.cliques + l.cliques, visitantes: s.visitantes + l.visitantes, vendas: s.vendas + l.vendas, centavos: s.centavos + l.centavos }),
    { cliques: 0, visitantes: 0, vendas: 0, centavos: 0 },
  )
  return {
    granularidade,
    serie,
    linhas,
    total: { ...total, conversao: pct(total.vendas, total.visitantes) },
    anterior: anteriorCliques === null ? null : { cliques: anteriorCliques },
    semLink,
  }
}
