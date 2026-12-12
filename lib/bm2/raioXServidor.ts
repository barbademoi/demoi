/**
 * BARBERMETA · raio-x grátis: lê o arquivo do sistema SEM IA e sem guardar
 * nada (só a marca de uso, para o limite por endereço de rede).
 *
 * Usa o mesmo leitor do Lançar: as colunas saem do cabeçalho da tabela
 * (`receitaPeloCabecalho`) e o quadro de resumo, quando o relatório tem, dá o
 * bruto de cada barbeiro. Relatório que precisaria da IA para ser entendido
 * fica de fora (a página oferece o WhatsApp).
 */
import { createHash } from 'crypto'
import { lerArquivoDoSistema } from './arquivoSistema'
import { aplicarReceita, receitaPeloCabecalho, periodoDoTexto, COBERTURA_MINIMA, LINHAS_MINIMAS } from './arquivoReceita'
import { parteDoResumo } from './arquivoResumo'
import { montarRaioX, type RaioX } from './raioX'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** Por endereço de rede, em 24 horas. */
export const LIMITE_POR_IP = 6
/** No site todo, por hora (segura abuso em massa). */
export const LIMITE_POR_HORA = 120

export function hashDoIp(ip: string): string {
  return createHash('sha256').update(`raio-x:${ip}`).digest('hex').slice(0, 40)
}

export async function podeUsar(admin: Admin, ipHash: string): Promise<boolean> {
  const dia = new Date(Date.now() - 24 * 3600_000).toISOString()
  const hora = new Date(Date.now() - 3600_000).toISOString()
  const [{ count: doIp }, { count: geral }] = await Promise.all([
    admin.from('bm2_raiox_uso').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('criado_em', dia),
    admin.from('bm2_raiox_uso').select('id', { count: 'exact', head: true }).gte('criado_em', hora),
  ])
  return (doIp ?? 0) < LIMITE_POR_IP && (geral ?? 0) < LIMITE_POR_HORA
}

export async function marcarUso(admin: Admin, ipHash: string, ok: boolean, barbeiros: number | null): Promise<void> {
  await admin.from('bm2_raiox_uso').insert({ ip_hash: ipHash, ok, barbeiros })
}

export type ResultadoRaioX = { ok: true; raio: RaioX } | { ok: false; erro: string; whatsapp?: boolean }

export async function lerRaioX(buf: Buffer): Promise<ResultadoRaioX> {
  const lido = await lerArquivoDoSistema(buf)
  if (lido.tipo === 'erro') return { ok: false, erro: lido.mensagem }
  if (lido.tipo === 'pdf') {
    return { ok: false, erro: 'Este PDF é uma imagem (escaneado). Exporte do sistema em PDF de texto, Excel ou CSV.', whatsapp: true }
  }
  const linhas = lido.tipo === 'longo' ? lido.linhas : lido.texto.split('\n')
  const periodo = periodoDoTexto(linhas)
  const receita = receitaPeloCabecalho(linhas)

  // Os nomes da equipe saem do próprio relatório (não há cadastro aqui): do
  // quadro de resumo, ou de uma primeira leitura das linhas. Com os nomes, o
  // título de cada profissional (que se repete em toda página) é reconhecido.
  const nomes = new Map<string, string>()
  const anotar = (nome: string) => {
    const n = nome.trim()
    if (n && !/^r\$|^\d/i.test(n) && !nomes.has(n)) nomes.set(n, `p${nomes.size}`)
  }
  for (const t of lido.resumos ?? []) for (const e of t.entidades) anotar(e.nome)
  const ler = (equipe: { id: string; nome: string }[]) => (receita ? aplicarReceita(linhas, receita, { completarFim: !lido.pdf, equipe }) : null)
  let res = ler(Array.from(nomes.entries()).map(([nome, id]) => ({ id, nome })))
  if (res && nomes.size === 0) {
    for (const l of res.linhas) anotar(l.prof)
    if (nomes.size) res = ler(Array.from(nomes.entries()).map(([nome, id]) => ({ id, nome })))
  }
  const comValor = res ? res.linhas.filter((l) => l.valor !== 0 || (l.comissao ?? 0) > 0).length : 0
  const servem = !!res && comValor >= LINHAS_MINIMAS && res.cobertura >= COBERTURA_MINIMA
  if (servem && res && res.linhas.every((l) => l.valor === 0)) {
    return { ok: false, erro: 'Este relatório mostra só a comissão de cada um. Para o raio-x, exporte o relatório de faturamento ou de atendimentos, com o valor de cada serviço.', whatsapp: true }
  }
  const equipe = Array.from(nomes.entries()).map(([nome, id]) => ({ id, nome }))
  const resumo = lido.resumos?.length && equipe.length ? parteDoResumo(lido.resumos, equipe, periodo) : null

  if (!servem && !resumo) {
    return { ok: false, erro: 'Não consegui ler este relatório sozinho. Tente o relatório de atendimentos ou de faturamento por profissional, em Excel ou CSV.', whatsapp: true }
  }
  const raio = montarRaioX(servem && res ? res.linhas : [], { periodo, resumo })
  if (!raio || raio.total.faturamento <= 0) return { ok: false, erro: 'O relatório não tem valores por profissional.', whatsapp: true }
  return { ok: true, raio }
}
