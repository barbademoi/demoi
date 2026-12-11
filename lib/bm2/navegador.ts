/**
 * BarberMeta 2.0 · NAVEGADOR NA NUVEM (teste).
 *
 * Um Chrome de verdade roda na Browserbase. O dono vê e mexe nele ao vivo
 * dentro do BarberMeta (o "live view", num iframe), entra no próprio sistema
 * de gestão com a senha dele e abre o relatório. O BarberMeta lê o texto da
 * página e manda para o mesmo leitor do arquivo exportado.
 *
 * Como o servidor comanda o navegador: WebDriver por HTTP (o endereço
 * `seleniumRemoteUrl` da sessão, com a `signingKey` no cabeçalho). É HTTP
 * simples, sem WebSocket: funciona numa função da Vercel, chamada a chamada,
 * sem dependência nova.
 *
 * O que fica guardado (tabela bm2_navegador, só a chave de serviço lê):
 *   - o CONTEXTO da Browserbase: os cookies do login, para o "Atualizar" abrir
 *     o relatório já logado. A senha não passa pelo BarberMeta (só se o dono
 *     usar a caixa "Digitar aqui", e mesmo assim não é gravada);
 *   - a sessão aberta e a chave de controle dela;
 *   - o endereço do relatório escolhido.
 *
 * Captcha automático DESLIGADO, sem modo "stealth", sem gravação de tela: se o
 * site pedir "não sou robô", quem resolve é o dono, ao vivo.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { contarValores } from './navegadorPagina'

const API = 'https://api.browserbase.com/v1'
/** O mais perto do Brasil entre as regiões da Browserbase. */
const REGIAO = 'us-east-1'

/** Teste: só o admin (e o Admin 2 dele) vê e usa. */
export const NAVEGADOR_SO_ADMIN = true

export type MotivoNavegador = 'sem_chave' | 'ocupado' | 'api' | 'sessao' | 'pagina'

export class ErroNavegador extends Error {
  constructor(public motivo: MotivoNavegador, detalhe: string) {
    super(detalhe)
  }
}

function chave(): string {
  return (process.env.BROWSERBASE_API_KEY ?? '').trim()
}

export function navegadorConfigurado(): boolean {
  return chave().length > 0
}

async function api<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown): Promise<T> {
  if (!navegadorConfigurado()) throw new ErroNavegador('sem_chave', 'BROWSERBASE_API_KEY ausente')
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { 'X-BB-API-Key': chave(), 'Content-Type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })
  if (!r.ok) {
    const t = await r.text().catch(() => '')
    throw new ErroNavegador(r.status === 429 ? 'ocupado' : 'api', `browserbase ${metodo} ${caminho}: ${r.status} ${t.slice(0, 200)}`)
  }
  if (r.status === 204) return null as T
  return (await r.json()) as T
}

// ─── Sessão ──────────────────────────────────────────────────────────────────

/** O que o servidor precisa para comandar a sessão aberta. NUNCA vai para o aparelho. */
export type Conexao = {
  sessaoId: string
  chave: string
  /** https://connect.<região>.browserbase.com/webdriver */
  base: string
  webdriver: string
  expira: string
}

export async function criarContexto(): Promise<string> {
  const c = await api<{ id: string }>('POST', '/contexts', {})
  return c.id
}

export async function abrirSessao(opcoes: {
  contextoId: string
  barbeariaId: string
  largura: number
  altura: number
  minutos: number
}): Promise<Conexao> {
  const largura = Math.round(Math.min(1440, Math.max(360, opcoes.largura || 1280)))
  const altura = Math.round(Math.min(1000, Math.max(560, opcoes.altura || 800)))
  const s = await api<{ id: string; signingKey: string; seleniumRemoteUrl: string; expiresAt: string }>('POST', '/sessions', {
    timeout: Math.round(opcoes.minutos * 60),
    keepAlive: true,
    region: REGIAO,
    userMetadata: { barbearia: opcoes.barbeariaId },
    browserSettings: {
      solveCaptchas: false,
      recordSession: false,
      logSession: false,
      viewport: { width: largura, height: altura },
      context: { id: opcoes.contextoId, persist: true },
    },
  })
  const base = s.seleniumRemoteUrl.replace(/^http:/, 'https:').replace(/\/$/, '')
  const conexao: Conexao = { sessaoId: s.id, chave: s.signingKey, base, webdriver: '', expira: s.expiresAt }
  try {
    const r = await fetch(`${base}/session`, {
      method: 'POST',
      headers: { 'x-bb-signing-key': s.signingKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: 'chrome' } } }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    })
    const j = (await r.json().catch(() => null)) as { value?: { sessionId?: string } } | null
    if (!r.ok || !j?.value?.sessionId) throw new ErroNavegador('api', `webdriver: ${r.status}`)
    conexao.webdriver = j.value.sessionId
    await wd(conexao, 'POST', '/timeouts', { pageLoad: 20_000, script: 15_000 })
  } catch (e) {
    await liberarSessao(s.id).catch(() => {})
    throw e
  }
  return conexao
}

/** Fecha a sessão (para de contar minutos) e salva os cookies no contexto. */
export async function liberarSessao(sessaoId: string): Promise<void> {
  await api('POST', `/sessions/${sessaoId}`, { status: 'REQUEST_RELEASE' })
}

/**
 * O endereço do "ao vivo" da aba que está na frente (a última aberta: login
 * que abre aba nova continua aparecendo).
 */
export async function linkAoVivo(sessaoId: string): Promise<string> {
  const d = await api<{ debuggerFullscreenUrl: string; pages?: { url: string; debuggerFullscreenUrl: string }[] }>(
    'GET', `/sessions/${sessaoId}/debug`,
  )
  const paginas = (d.pages ?? []).filter((p) => p.debuggerFullscreenUrl)
  const util = paginas.filter((p) => p.url && p.url !== 'about:blank')
  const escolhida = (util.length ? util : paginas).at(-1)
  return escolhida?.debuggerFullscreenUrl ?? d.debuggerFullscreenUrl
}

// ─── WebDriver por HTTP ──────────────────────────────────────────────────────

async function wd<T = unknown>(c: Conexao, metodo: 'GET' | 'POST' | 'DELETE', caminho: string, corpo?: unknown, ms = 25_000): Promise<T> {
  const r = await fetch(`${c.base}/session/${c.webdriver}${caminho}`, {
    method: metodo,
    headers: { 'x-bb-signing-key': c.chave, 'Content-Type': 'application/json' },
    body: metodo === 'POST' ? JSON.stringify(corpo ?? {}) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(ms),
  })
  const j = (await r.json().catch(() => null)) as { value?: unknown } | null
  if (!r.ok) {
    const v = (j?.value ?? {}) as { error?: string; message?: string }
    const sessao = v.error === 'invalid session id' || r.status === 404 || r.status === 410
    throw new ErroNavegador(sessao ? 'sessao' : 'pagina', `webdriver ${caminho}: ${r.status} ${v.error ?? ''} ${(v.message ?? '').slice(0, 120)}`)
  }
  return j?.value as T
}

async function rodar<T>(c: Conexao, script: string, args: unknown[] = []): Promise<T> {
  return wd<T>(c, 'POST', '/execute/sync', { script, args })
}

/** Fica na aba que está na frente (a última aberta). */
async function irParaUltimaAba(c: Conexao): Promise<void> {
  const abas = await wd<string[]>(c, 'GET', '/window/handles').catch(() => [] as string[])
  const atual = await wd<string>(c, 'GET', '/window').catch(() => '')
  const ultima = abas.at(-1)
  if (ultima && ultima !== atual) await wd(c, 'POST', '/window', { handle: ultima }).catch(() => {})
}

/** Abre o endereço. Página lenta (passa de 20 s) segue assim mesmo: o que carregou serve. */
export async function irPara(c: Conexao, url: string): Promise<void> {
  await irParaUltimaAba(c)
  try {
    await wd(c, 'POST', '/url', { url }, 30_000)
  } catch (e) {
    if (e instanceof ErroNavegador && e.motivo === 'sessao') throw e
  }
}

export async function voltar(c: Conexao): Promise<void> {
  await irParaUltimaAba(c)
  await wd(c, 'POST', '/back').catch(() => {})
}

const TECLAS: Record<string, string> = { Enter: '', Tab: '', Backspace: '' }

/**
 * Digita no campo que está selecionado no navegador (o dono toca no campo no
 * "ao vivo" e escreve aqui: no celular, o teclado não abre dentro do ao vivo).
 * O texto não é gravado em lugar nenhum.
 */
export async function digitar(c: Conexao, texto: string, tecla?: keyof typeof TECLAS): Promise<boolean> {
  await irParaUltimaAba(c)
  if (texto) {
    const el = await wd<Record<string, string> | null>(c, 'GET', '/element/active').catch(() => null)
    const id = el ? Object.values(el)[0] : null
    if (!id) return false
    await wd(c, 'POST', `/element/${id}/value`, { text: texto })
  }
  if (tecla && TECLAS[tecla]) {
    const v = TECLAS[tecla]
    await wd(c, 'POST', '/actions', {
      actions: [{ type: 'key', id: 'teclado', actions: [{ type: 'keyDown', value: v }, { type: 'keyUp', value: v }] }],
    })
    await wd(c, 'DELETE', '/actions').catch(() => {})
  }
  return true
}

// ─── Leitura da página ───────────────────────────────────────────────────────

export type PaginaLida = {
  url: string
  titulo: string
  texto: string
  pedeLogin: boolean
  valores: number
}

/**
 * Lê o texto da página e de todos os quadros (iframes) dela. Os do mesmo
 * site, direto; os de outro site, entrando em cada um pelo WebDriver.
 */
const SCRIPT_PAGINA = `
  const visivel = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  const senha = (doc) => Array.from(doc.querySelectorAll('input[type="password"]')).some(visivel);
  const quadros = [];
  let pedeLogin = senha(document);
  for (let i = 0; i < window.frames.length && i < 12; i++) {
    try {
      const d = window.frames[i].document;
      quadros.push(d && d.body ? d.body.innerText : '');
      if (d && senha(d)) pedeLogin = true;
    } catch (e) {
      quadros.push(null);
    }
  }
  return {
    url: location.href,
    titulo: document.title || '',
    texto: document.body ? document.body.innerText : '',
    quadros: quadros,
    pedeLogin: pedeLogin,
  };
`

export async function lerPagina(c: Conexao): Promise<PaginaLida> {
  await irParaUltimaAba(c)
  await wd(c, 'POST', '/frame', { id: null }).catch(() => {})
  const r = await rodar<{ url: string; titulo: string; texto: string; quadros: (string | null)[]; pedeLogin: boolean }>(c, SCRIPT_PAGINA)
  const partes = [r.texto ?? '']
  let pedeLogin = !!r.pedeLogin
  for (let i = 0; i < (r.quadros ?? []).length; i++) {
    const q = r.quadros[i]
    if (q != null) {
      partes.push(q)
      continue
    }
    // Quadro de outro site: entra nele.
    try {
      await wd(c, 'POST', '/frame', { id: i })
      const dentro = await rodar<{ texto: string; senha: boolean }>(
        c,
        `return { texto: document.body ? document.body.innerText : '', senha: Array.from(document.querySelectorAll('input[type="password"]')).some((el) => el.offsetWidth || el.offsetHeight) }`,
      )
      partes.push(dentro.texto ?? '')
      if (dentro.senha) pedeLogin = true
    } catch {
      /* quadro que não deixa ler: segue */
    } finally {
      await wd(c, 'POST', '/frame/parent').catch(() => {})
    }
  }
  const texto = partes.filter((t) => t && t.trim()).join('\n')
  return { url: r.url, titulo: r.titulo, texto, pedeLogin, valores: contarValores(texto) }
}

/**
 * Espera o relatório terminar de aparecer (sistema que carrega os números
 * depois da página): lê até o texto parar de mudar, ou até o prazo.
 */
export async function esperarPagina(c: Conexao, prazoMs = 14_000): Promise<PaginaLida> {
  const fim = Date.now() + prazoMs
  let anterior: PaginaLida | null = null
  for (;;) {
    const agora = await lerPagina(c)
    if (agora.pedeLogin) return agora
    const estavel = anterior && anterior.texto.length === agora.texto.length && anterior.valores === agora.valores
    if (estavel && agora.valores > 0) return agora
    if (Date.now() + 1500 > fim) return agora
    anterior = agora
    await new Promise((ok) => setTimeout(ok, 1500))
  }
}

/** Print da tela (para página sem texto, como relatório em imagem). PNG em base64. */
export async function printDaTela(c: Conexao): Promise<string | null> {
  return wd<string>(c, 'GET', '/screenshot').catch(() => null)
}

// ─── Estado guardado ─────────────────────────────────────────────────────────

export type LinhaNavegador = {
  barbearia_id: string
  contexto_id: string | null
  sessao_id: string | null
  sessao_chave: string | null
  sessao_webdriver: string | null
  sessao_conexao: string | null
  sessao_expira: string | null
  endereco_inicial: string | null
  relatorio_url: string | null
  relatorio_titulo: string | null
  relatorio_em: string | null
}

export async function lerEstado(barbeariaId: string): Promise<LinhaNavegador | null> {
  const db = createAdminClient()
  const { data } = await db.from('bm2_navegador').select('*').eq('barbearia_id', barbeariaId).maybeSingle()
  return (data as LinhaNavegador | null) ?? null
}

export async function gravarEstado(barbeariaId: string, campos: Partial<Omit<LinhaNavegador, 'barbearia_id'>>): Promise<void> {
  const db = createAdminClient()
  const { error } = await db
    .from('bm2_navegador')
    .upsert({ barbearia_id: barbeariaId, ...campos, atualizado_em: new Date().toISOString() }, { onConflict: 'barbearia_id' })
  if (error) throw new Error(`bm2_navegador: ${error.message}`)
}

/** A sessão guardada, se ainda está no prazo (com folga de 20 s). */
export function conexaoGuardada(l: LinhaNavegador | null): Conexao | null {
  if (!l?.sessao_id || !l.sessao_chave || !l.sessao_webdriver || !l.sessao_conexao || !l.sessao_expira) return null
  if (new Date(l.sessao_expira).getTime() < Date.now() + 20_000) return null
  return { sessaoId: l.sessao_id, chave: l.sessao_chave, base: l.sessao_conexao, webdriver: l.sessao_webdriver, expira: l.sessao_expira }
}

export function camposDaConexao(c: Conexao | null) {
  return {
    sessao_id: c?.sessaoId ?? null,
    sessao_chave: c?.chave ?? null,
    sessao_webdriver: c?.webdriver ?? null,
    sessao_conexao: c?.base ?? null,
    sessao_expira: c?.expira ?? null,
  }
}
