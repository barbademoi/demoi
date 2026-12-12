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
import { acumularRaio, juntarRaioX, tipoPeloNome, NAO_CLIENTE, type ParteRaio, type RaioX, type ResumoRaio } from './raioX'
import { normalizar } from './arquivoPartes'
import type { LinhaLida } from './arquivoReceita'
import type { ParteLida } from './arquivoPartes'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** Raio-x por endereço de rede, em 24 horas. */
export const LIMITE_POR_IP = 6
/** No site todo, por hora (segura abuso em massa). */
export const LIMITE_POR_HORA = 120
/** Arquivos lidos por endereço de rede, em 24 horas (cada raio-x lê até 4). */
export const LIMITE_ARQUIVOS_POR_IP = 24
export const LIMITE_ARQUIVOS_POR_HORA = 600

type TipoUso = 'raio' | 'arquivo'

export function hashDoIp(ip: string): string {
  return createHash('sha256').update(`raio-x:${ip}`).digest('hex').slice(0, 40)
}

export async function podeUsar(admin: Admin, ipHash: string, tipo: TipoUso = 'raio'): Promise<boolean> {
  const dia = new Date(Date.now() - 24 * 3600_000).toISOString()
  const hora = new Date(Date.now() - 3600_000).toISOString()
  const [{ count: doIp }, { count: geral }] = await Promise.all([
    admin.from('bm2_raiox_uso').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).eq('tipo', tipo).gte('criado_em', dia),
    admin.from('bm2_raiox_uso').select('id', { count: 'exact', head: true }).eq('tipo', tipo).gte('criado_em', hora),
  ])
  const [porIp, porHora] = tipo === 'raio' ? [LIMITE_POR_IP, LIMITE_POR_HORA] : [LIMITE_ARQUIVOS_POR_IP, LIMITE_ARQUIVOS_POR_HORA]
  return (doIp ?? 0) < porIp && (geral ?? 0) < porHora
}

export async function marcarUso(admin: Admin, ipHash: string, ok: boolean, barbeiros: number | null, tipo: TipoUso = 'raio'): Promise<void> {
  await admin.from('bm2_raiox_uso').insert({ ip_hash: ipHash, ok, barbeiros, tipo })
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
 * Um relatório lido em forma compacta: é o que volta para o navegador depois
 * de ler cada arquivo, e o que ele manda de volta no fim para juntar tudo.
 * Assim cada arquivo vai num pedido (até uns 4 MB cada) e nada fica guardado
 * aqui. O nome do cliente vai embaralhado (só serve para contar clientes e
 * ver de quanto em quanto tempo voltam).
 */
export interface ParteCompacta {
  /** Impressão do arquivo: o mesmo arquivo duas vezes conta uma vez. */
  id: string
  nome: string
  periodo: string
  /** Nomes dos profissionais; cada linha aponta para um deles. */
  nomes: string[]
  /** [profissional, data, tipo (s, p ou a), valor, visita "hora|cliente embaralhado"] */
  linhas: [number, string, 's' | 'p' | 'a', number, string][]
  resumo: ResumoRaio['totais'] | null
}

const TIPO_CURTO: Record<'servico' | 'produto' | 'assinatura', 's' | 'p' | 'a'> = { servico: 's', produto: 'p', assinatura: 'a' }
const TIPO_LONGO: Record<'s' | 'p' | 'a', 'servico' | 'produto' | 'assinatura'> = { s: 'servico', p: 'produto', a: 'assinatura' }

const embaralhar = (cliente: string) => createHash('sha256').update(`raio-x-cliente:${cliente}`).digest('hex').slice(0, 12)

export function idDoArquivo(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex').slice(0, 32)
}

function compactar(id: string, nome: string, lido: Extract<Lido, { ok: true }>): ParteCompacta {
  const nomes: string[] = []
  const indice = new Map<string, number>()
  const linhas: ParteCompacta['linhas'] = []
  for (const l of lido.linhas) {
    if (!l.prof || l.valor < 0) continue
    const peloNome = tipoPeloNome(l.item)
    const tipo = l.tipo === 'servico' && peloNome !== 'servico' ? peloNome : l.tipo ?? peloNome
    if (tipo === 'ignorar') continue
    let i = indice.get(l.prof)
    if (i === undefined) {
      i = nomes.length
      nomes.push(l.prof)
      indice.set(l.prof, i)
    }
    let visita = ''
    if (l.visita) {
      const [hora, ...resto] = l.visita.split('|')
      const cliente = resto.join('|').trim()
      const nc = normalizar(cliente)
      visita = `${hora}|${!cliente || NAO_CLIENTE.test(nc) ? nc : embaralhar(nc)}`
    }
    linhas.push([i, l.data, TIPO_CURTO[tipo], Math.round(l.valor * 100) / 100, visita])
  }
  const resumo = lido.resumo?.totais.length
    ? lido.resumo.totais.map((t) => ({
        nome: t.nome, faturamento: t.faturamento, atendimentos: t.atendimentos,
        bruto: t.bruto ?? null, servicos: t.servicos ?? null, produtos: t.produtos ?? null, assinaturas: t.assinaturas ?? null,
      }))
    : null
  return { id, nome, periodo: lido.periodo, nomes, linhas, resumo }
}

function expandir(p: ParteCompacta): { linhas: LinhaLida[]; resumo: ResumoRaio | null } {
  return {
    linhas: p.linhas.map(([i, data, t, valor, visita]) => ({
      prof: p.nomes[i] ?? '', data, item: '', tipo: TIPO_LONGO[t], valor, comissao: null, visita,
    })),
    resumo: p.resumo ? { totais: p.resumo } : null,
  }
}

export type LeituraArquivo = { ok: true; parte: ParteCompacta } | { ok: false; erro: string; whatsapp?: boolean }

/** Lê um arquivo e devolve a forma compacta (ou o motivo de não ler). */
export async function lerArquivoRaioX(buf: Buffer, nome: string): Promise<LeituraArquivo> {
  let r: Lido
  try {
    r = await lerUmRelatorio(buf)
  } catch (e) {
    console.error('[raio-x] arquivo:', e)
    r = { ok: false, erro: 'Não deu para ler este arquivo. Tente exportar de novo, em Excel ou CSV.', whatsapp: true }
  }
  if (!r.ok) return r
  return { ok: true, parte: compactar(idDoArquivo(buf), nome, r) }
}

/**
 * Vários relatórios (ex.: 3 meses) num raio-x só. O mesmo arquivo duas vezes
 * conta uma vez, e o dia que já veio num relatório anterior não conta de
 * novo. Um arquivo que não lê não derruba os outros: vira um aviso.
 */
export async function lerVariosRaioX(arquivos: { nome: string; buf: Buffer }[]): Promise<ResultadoRaioX> {
  const avisos: string[] = []
  const partes: ParteCompacta[] = []
  let primeiroErro: Extract<LeituraArquivo, { ok: false }> | null = null
  for (const a of arquivos.slice(0, MAX_ARQUIVOS)) {
    const r = await lerArquivoRaioX(a.buf, a.nome)
    if (!r.ok) {
      primeiroErro ??= r
      if (arquivos.length > 1) avisos.push(`${a.nome || 'Um arquivo'} não leu: ${r.erro}`)
      continue
    }
    partes.push(r.parte)
  }
  if (partes.length === 0) return primeiroErro ?? { ok: false, erro: 'Faltou o arquivo.' }
  const r = juntarPartes(partes)
  if (r.ok && avisos.length) return { ...r, avisos: [...avisos, ...(r.avisos ?? [])] }
  return r
}

/** Junta as partes já lidas (cada arquivo lido num pedido próprio). */
export function juntarPartes(entrada: ParteCompacta[]): ResultadoRaioX {
  const avisos: string[] = []
  const ids = new Set<string>()
  const diasVistos = new Set<string>()
  const periodosVistos = new Set<string>()
  const partes: ParteRaio[] = []
  for (const p of entrada.slice(0, MAX_ARQUIVOS)) {
    const nome = p.nome || 'Um arquivo'
    if (ids.has(p.id)) {
      avisos.push(`${nome} veio repetido e contou uma vez só.`)
      continue
    }
    ids.add(p.id)
    const lido = expandir(p)
    // Tira os dias repetidos: o relatório que chega depois só traz os dias
    // novos. Se ele repetir algum dia, o quadro de resumo dele (que não separa
    // por dia) deixa de valer, e ficam as linhas.
    const dias = new Set(lido.linhas.map((l) => l.data).filter(Boolean))
    const repetidos = Array.from(dias).filter((d) => diasVistos.has(d))
    if (dias.size > 0 && repetidos.length === dias.size) {
      avisos.push(`${nome} tem só dias que já estavam em outro relatório e ficou de fora.`)
      continue
    }
    if (dias.size === 0 && p.periodo && periodosVistos.has(p.periodo)) {
      avisos.push(`${nome} é do mesmo período de outro relatório e ficou de fora.`)
      continue
    }
    let linhas = lido.linhas
    let resumo = lido.resumo
    if (repetidos.length > 0) {
      const rep = new Set(repetidos)
      linhas = linhas.filter((l) => !rep.has(l.data))
      resumo = null
      avisos.push(`${nome} repetia ${repetidos.length} ${repetidos.length === 1 ? 'dia' : 'dias'} de outro relatório; esses dias contaram uma vez só.`)
    }
    dias.forEach((d) => diasVistos.add(d))
    if (p.periodo) periodosVistos.add(p.periodo)
    partes.push(acumularRaio(linhas, { periodo: repetidos.length ? '' : p.periodo, resumo }))
  }
  if (partes.length === 0) return { ok: false, erro: 'Os arquivos repetem o mesmo período. Suba um relatório de cada mês.' }

  const raio = juntarRaioX(partes)
  if (!raio || raio.total.faturamento <= 0) return { ok: false, erro: 'O relatório não tem valores por profissional.', whatsapp: true }
  return avisos.length ? { ok: true, raio, avisos } : { ok: true, raio }
}

/** Até quantas linhas, somando as partes (uns 3 meses de uma casa grande, com folga). */
export const MAX_LINHAS = 80_000
const num = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e8 ? v : NaN)
const texto = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)

/** Confere a forma das partes que o navegador mandou de volta. null = inválidas. */
export function validarPartes(v: unknown): ParteCompacta[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_ARQUIVOS) return null
  let total = 0
  const out: ParteCompacta[] = []
  for (const p of v as Record<string, unknown>[]) {
    if (!p || typeof p !== 'object') return null
    const id = texto(p.id, 80)
    const nome = texto(p.nome, 160) ?? ''
    const periodo = texto(p.periodo, 80) ?? ''
    if (!id || !Array.isArray(p.nomes) || p.nomes.length > 200 || !Array.isArray(p.linhas)) return null
    const nomes = (p.nomes as unknown[]).map((n) => texto(n, 120))
    if (nomes.some((n) => n === null)) return null
    total += p.linhas.length
    if (total > MAX_LINHAS) return null
    const linhas: ParteCompacta['linhas'] = []
    for (const l of p.linhas as unknown[]) {
      if (!Array.isArray(l) || l.length !== 5) return null
      const [i, data, t, valor, visita] = l
      if (!Number.isInteger(i) || i < 0 || i >= nomes.length) return null
      if (typeof data !== 'string' || !/^[\d/.-]{0,12}$/.test(data)) return null
      if (t !== 's' && t !== 'p' && t !== 'a') return null
      if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0 || valor > 1e6) return null
      if (typeof visita !== 'string' || visita.length > 80) return null
      linhas.push([i, data, t, valor, visita])
    }
    let resumo: ParteCompacta['resumo'] = null
    if (p.resumo !== null && p.resumo !== undefined) {
      if (!Array.isArray(p.resumo) || p.resumo.length > 200) return null
      resumo = []
      for (const r of p.resumo as Record<string, unknown>[]) {
        const n = texto(r?.nome, 120)
        const campos = ['faturamento', 'atendimentos', 'bruto', 'servicos', 'produtos', 'assinaturas'].map((k) => num(r?.[k]))
        if (!n || campos.some((c) => Number.isNaN(c))) return null
        const [faturamento, atendimentos, bruto, servicos, produtos, assinaturas] = campos
        resumo.push({ nome: n, faturamento, atendimentos, bruto, servicos, produtos, assinaturas })
      }
    }
    out.push({ id, nome, periodo, nomes: nomes as string[], linhas, resumo })
  }
  return out
}
