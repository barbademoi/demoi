/**
 * BarberMeta 2.0 · navegador na nuvem: peças puras (sem rede), testáveis.
 *
 *   - ajustarPeriodo: troca as duas datas do endereço do relatório pelas do
 *     mês do lançamento (mesma regra da extensão do Agenda Serviço);
 *   - paginaParaArquivo: transforma o texto da página do sistema num "Excel
 *     de página da web" (tabela HTML), que o leitor de arquivo de sempre
 *     (lerArquivoDoSistema) já sabe abrir. Assim a página de qualquer sistema
 *     passa pelo mesmo caminho do arquivo exportado: cabeçalho da tabela,
 *     quadro de resumo e, se precisar, a IA;
 *   - enderecoValido: só http(s), sem senha no endereço.
 */

const DATA = /(\d{4})-(\d{2})-(\d{2})|(\d{2})(\/|%2F)(\d{2})(\/|%2F)(\d{4})/gi
const ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Se a parte depois do "?" tem exatamente duas datas (ISO ou dd/mm/aaaa,
 * também com a barra codificada), troca pelas do ciclo. Senão, devolve igual:
 * melhor abrir o período que o dono escolheu do que adivinhar errado.
 */
export function ajustarPeriodo(url: string, ciclo: { inicioIso: string; ateIso: string } | null): string {
  if (!ciclo || !ISO.test(ciclo.inicioIso) || !ISO.test(ciclo.ateIso)) return url
  const corte = url.indexOf('?')
  if (corte < 0) return url
  const base = url.slice(0, corte)
  const resto = url.slice(corte)
  const achadas = resto.match(DATA) ?? []
  if (achadas.length !== 2) return url
  const novas = [ciclo.inicioIso, ciclo.ateIso]
  let i = 0
  const trocado = resto.replace(DATA, (_m, a: string | undefined, _mes, _dia, _d2, s1: string, _m2, s2: string) => {
    const [ano, mm, dd] = novas[i++].split('-')
    if (a) return `${ano}-${mm}-${dd}`
    return `${dd}${s1}${mm}${s2}${ano}`
  })
  return base + trocado
}

/** O que o dono digitou ("agendas.link", "https://...") vira um endereço que dá para abrir. */
export function enderecoValido(bruto: string): string | null {
  let t = String(bruto ?? '').trim()
  if (!t || t.length > 2000 || /\s/.test(t)) return null
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = `https://${t}`
  let u: URL
  try {
    u = new URL(t)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.username || u.password) return null
  if (!u.hostname.includes('.')) return null
  return u.toString()
}

/** Só o domínio, para mostrar ("agendas.link"). */
export function dominioDe(url: string | null | undefined): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Até onde a página entra (o leitor de arquivo aceita uns 3 MB em base64). */
export const MAX_TEXTO_PAGINA = 1_500_000

/**
 * O texto da página (innerText) já vem com as tabelas em colunas separadas
 * por tab e uma linha por linha da tabela. Cada linha vira uma linha da
 * tabela HTML; o resto da página (menu, títulos) vira linhas de uma célula
 * só, que o leitor ignora ou usa para achar o período.
 */
export function paginaParaArquivo(texto: string, titulo: string): string {
  const linhas = texto
    .slice(0, MAX_TEXTO_PAGINA)
    .replace(/ /g, ' ')
    .split(/\r?\n/)
    .map((l) => l.replace(/[   ]+/g, ' ').trimEnd())
    .filter((l) => l.trim().length > 0)
  const corpo = linhas
    .map((l) => `<tr>${l.split('\t').map((c) => `<td>${esc(c.trim())}</td>`).join('')}</tr>`)
    .join('\n')
  return `<html><head><meta charset="utf-8"><title>${esc(titulo || 'Relatório')}</title></head><body><table>\n${corpo}\n</table></body></html>`
}

/** Quantos valores em reais a página tem. Pouco = a página é imagem ou ainda não carregou. */
export function contarValores(texto: string): number {
  return (texto.match(/\d{1,3}(?:\.\d{3})*,\d{2}\b/g) ?? []).length
}
