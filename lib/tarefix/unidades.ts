/**
 * Unidades: um login, várias barbearias separadas (regras puras, sem banco).
 * A unidade aberta fica num cookie por aparelho; trocar passa pela rota
 * /tarefix/u/[id]?para=..., que confere se a unidade é do dono.
 */

/** Até quantas barbearias (principal + unidades) um dono pode ter. */
export const LIMITE_UNIDADES = 20

const PAINEL = '/tarefix/painel'

/** Destino interno seguro depois da troca (nada de outro site nem de sair do Tarefix). */
export function destinoSeguro(para: string | null | undefined): string {
  const p = String(para ?? '')
  if (!p.startsWith('/tarefix/') || p.startsWith('//') || p.includes('\\') || p.includes('..') || /[\s<>"']/.test(p)) return PAINEL
  return p
}

const pareceId = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s) || /^[0-9a-f-]{16,}$/i.test(s) || /^\d+$/.test(s)

/**
 * Para onde ir ao trocar de unidade estando em `pathname`: a mesma tela, sem
 * o que é de uma barbearia só (o colaborador aberto, por exemplo). O Meu dia é
 * da principal, então quem troca de lá cai no Hoje da outra.
 */
export function paraDaTroca(pathname: string | null | undefined): string {
  const partes = String(pathname ?? '').split(/[?#]/)[0].split('/').filter(Boolean)
  if (partes[0] !== 'tarefix' || partes[1] !== 'painel') return PAINEL
  const resto = partes.slice(2)
  if (resto[0] === 'meu-dia') return PAINEL
  const fica: string[] = []
  for (const p of resto) {
    if (pareceId(p) || fica.length >= 2) break
    fica.push(p)
  }
  return fica.length ? `${PAINEL}/${fica.join('/')}` : PAINEL
}

/** Link que abre a unidade neste aparelho e vai para `para`. */
export function urlDaUnidade(id: string, para: string = PAINEL): string {
  return `/tarefix/u/${id}?para=${encodeURIComponent(destinoSeguro(para))}`
}

/** Nome da unidade (limpo) ou o erro para mostrar. */
export function validarNomeUnidade(nome: string | null | undefined): { ok: true; nome: string } | { ok: false; erro: string } {
  const n = String(nome ?? '').replace(/\s+/g, ' ').trim()
  if (n.length < 2) return { ok: false, erro: 'Dê um nome para a unidade (ex.: Unidade Centro).' }
  if (n.length > 60) return { ok: false, erro: 'Nome muito longo (até 60 letras).' }
  return { ok: true, nome: n }
}

/** Notificação do dono com várias barbearias: diz de qual unidade é. */
export function tituloDaUnidade(titulo: string, unidade: string | null | undefined): string {
  return unidade ? `${unidade} · ${titulo}` : titulo
}

/** Percentual das tarefas de hoje somando a equipe toda (null = sem tarefas hoje). */
export function percentualDaEquipe(placares: ({ pontos: number; pontosTotal: number } | null)[]): number | null {
  const validos = placares.filter((p): p is { pontos: number; pontosTotal: number } => Boolean(p && p.pontosTotal > 0))
  if (validos.length === 0) return null
  const feitos = validos.reduce((s, p) => s + p.pontos, 0)
  const total = validos.reduce((s, p) => s + p.pontosTotal, 0)
  return Math.round((feitos / total) * 100)
}

/**
 * Aviso para o dono com várias barbearias: o título diz de qual unidade é, o
 * toque abre o app já nela e a tag não se mistura com o mesmo aviso de outra
 * unidade (tags com id já são únicas e ficam como estão).
 * Sem `nomeUnidade` (dono com uma barbearia só), devolve a mensagem igual.
 */
export function mensagemDaUnidade<M extends { titulo: string; url: string; tag?: string }>(msg: M, empresaId: string, nomeUnidade: string | null | undefined): M {
  if (!nomeUnidade) return msg
  const temId = (t: string) => /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(t)
  return {
    ...msg,
    titulo: tituloDaUnidade(msg.titulo, nomeUnidade),
    url: msg.url.startsWith('/tarefix/painel') ? urlDaUnidade(empresaId, msg.url) : msg.url,
    ...(msg.tag && !temId(msg.tag) ? { tag: `${msg.tag}-u${empresaId.slice(0, 8)}` } : {}),
  }
}
