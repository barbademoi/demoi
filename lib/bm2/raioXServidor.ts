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
import { acumularRaio, juntarRaioX, type ParteRaio, type RaioX } from './raioX'
import type { LinhaLida } from './arquivoReceita'
import type { ParteLida } from './arquivoPartes'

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

export type ResultadoRaioX = { ok: true; raio: RaioX; avisos?: string[] } | { ok: false; erro: string; whatsapp?: boolean }

/** Um relatório lido, antes de virar raio-x. */
type Lido =
  | { ok: true; linhas: LinhaLida[]; resumo: ParteLida | null; periodo: string }
  | { ok: false; erro: string; whatsapp?: boolean }

/** Até quantos relatórios de uma vez (uns 3 meses, com folga). */
export const MAX_ARQUIVOS = 4

async function lerUmRelatorio(buf: Buffer): Promise<Lido> {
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
  return { ok: true, linhas: servem && res ? res.linhas : [], resumo, periodo }
}


/**
 * Vários relatórios (ex.: 3 meses) num raio-x só. O mesmo arquivo duas vezes
 * conta uma vez, e o dia que já veio num relatório anterior não conta de
 * novo. Um arquivo que não lê não derruba os outros: vira um aviso.
 */
export async function lerVariosRaioX(arquivos: { nome: string; buf: Buffer }[]): Promise<ResultadoRaioX> {
  const avisos: string[] = []
  const vistos = new Set<string>()
  const lidos: { nome: string; lido: Extract<Lido, { ok: true }> }[] = []
  let primeiroErro: Extract<Lido, { ok: false }> | null = null
  for (const a of arquivos.slice(0, MAX_ARQUIVOS)) {
    const hash = createHash('sha256').update(a.buf).digest('hex')
    if (vistos.has(hash)) {
      avisos.push(`${a.nome || 'Um arquivo'} veio repetido e contou uma vez só.`)
      continue
    }
    vistos.add(hash)
    let r: Lido
    try {
      r = await lerUmRelatorio(a.buf)
    } catch (e) {
      console.error('[raio-x] arquivo:', e)
      r = { ok: false, erro: 'Não deu para ler este arquivo. Tente exportar de novo, em Excel ou CSV.', whatsapp: true }
    }
    if (!r.ok) {
      primeiroErro ??= r
      if (arquivos.length > 1) avisos.push(`${a.nome || 'Um arquivo'} não leu: ${r.erro}`)
      continue
    }
    lidos.push({ nome: a.nome, lido: r })
  }
  if (lidos.length === 0) return primeiroErro ?? { ok: false, erro: 'Faltou o arquivo.' }

  // Tira os dias repetidos: o relatório que chega depois só traz os dias novos.
  // Se ele repetir algum dia, o quadro de resumo dele (que não separa por dia)
  // deixa de valer, e ficam as linhas.
  const diasVistos = new Set<string>()
  const periodosVistos = new Set<string>()
  const partes: ParteRaio[] = []
  for (const { nome, lido } of lidos) {
    const dias = new Set(lido.linhas.map((l) => l.data).filter(Boolean))
    const repetidos = Array.from(dias).filter((d) => diasVistos.has(d))
    if (dias.size > 0 && repetidos.length === dias.size) {
      avisos.push(`${nome || 'Um arquivo'} tem só dias que já estavam em outro relatório e ficou de fora.`)
      continue
    }
    if (dias.size === 0 && lido.periodo && periodosVistos.has(lido.periodo)) {
      avisos.push(`${nome || 'Um arquivo'} é do mesmo período de outro relatório e ficou de fora.`)
      continue
    }
    let linhas = lido.linhas
    let resumo = lido.resumo
    if (repetidos.length > 0) {
      const rep = new Set(repetidos)
      linhas = linhas.filter((l) => !rep.has(l.data))
      resumo = null
      avisos.push(`${nome || 'Um arquivo'} repetia ${repetidos.length} ${repetidos.length === 1 ? 'dia' : 'dias'} de outro relatório; esses dias contaram uma vez só.`)
    }
    dias.forEach((d) => diasVistos.add(d))
    if (lido.periodo) periodosVistos.add(lido.periodo)
    partes.push(acumularRaio(linhas, { periodo: repetidos.length ? '' : lido.periodo, resumo }))
  }
  if (partes.length === 0) return { ok: false, erro: 'Os arquivos repetem o mesmo período. Suba um relatório de cada mês.' }

  const raio = juntarRaioX(partes)
  if (!raio || raio.total.faturamento <= 0) return { ok: false, erro: 'O relatório não tem valores por profissional.', whatsapp: true }
  return avisos.length ? { ok: true, raio, avisos } : { ok: true, raio }
}
