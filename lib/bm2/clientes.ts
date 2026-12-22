/**
 * Clientes e agenda: regras puras sobre as visitas lidas dos relatórios do
 * sistema de gestão (nome do cliente, dia, hora, barbeiro, itens).
 *
 * Tudo aqui é conta feita no código. Mensagens para cliente saem do celular
 * do barbeiro, com o texto pronto para copiar — o BarberMeta não manda nada
 * ao cliente.
 */
import type { Bloco, MensagemGerente } from './gerente'
import { reais, primeiroNome } from './formato'

export interface ItemVisita { n: string; v: number }

export interface Visita {
  data: string // AAAA-MM-DD
  hora: string // HH:MM ou ''
  cliente: string
  chave: string
  barbeiro_id: string | null
  barbeiro_nome: string
  servicos: ItemVisita[]
  produtos: ItemVisita[]
  valor: number
  assinatura: boolean
}

export interface Cliente {
  chave: string
  nome: string
  visitas: number
  gasto: number
  /** Gasto avulso (sem as visitas do clube) nos últimos 30 dias. */
  gasto30: number
  visitas30: number
  primeira: string
  ultima: string
  /** Mediana de dias entre as visitas (null com 1 visita). */
  intervalo: number | null
  diasSemVir: number
  barbeiroId: string | null
  barbeiroNome: string
  assinante: boolean
  ultimaCompraProduto: { data: string; nome: string } | null
  /** Hora mais comum (HH) e dia da semana mais comum (0–6). */
  horaComum: number | null
  diaSemanaComum: number | null
}

// ─── Utilidades ─────────────────────────────────────────────────────────────

export function chaveCliente(nome: string): string {
  return nome
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Nome que serve para chamar o cliente: rejeita "consumidor", "cliente", vazio. */
/** "joao da silva" → "Joao da Silva" (o leitor guarda o nome sem maiúsculas). */
export function nomeProprio(nome: string): string {
  return nome
    .trim()
    .split(/\s+/)
    .map((p, i) => (i > 0 && /^(da|de|do|das|dos|e)$/i.test(p) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' ')
}

export function nomeValido(nome: string): boolean {
  const c = chaveCliente(nome)
  if (c.length < 3 || !/[a-z]/.test(c)) return false
  return !/^(consumidor|cliente|avulso|sem nome|nao informado|balcao|venda|n a)\b/.test(c)
}

export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

/**
 * Visitas já gravadas que o relatório novo mostra com outro barbeiro (mesmo
 * dia, hora e cliente): sobra de um relatório lido errado antes. Saem antes de
 * gravar as novas, senão a visita conta duas vezes. Se o relatório mostra a
 * mesma visita com os dois barbeiros (pai e filho de mesmo nome, por
 * exemplo), as duas ficam.
 */
export function visitasTrocadasDeBarbeiro(
  novas: { data: string; hora: string; chave: string; barbeiro_nome: string }[],
  gravadas: { id: string; data: string; hora: string | null; cliente_chave: string; barbeiro_nome: string | null }[],
): string[] {
  const visita = (data: string, hora: string, chave: string) => `${data}|${hora}|${chave.slice(0, 120)}`
  const doRelatorio = new Set<string>()
  const comBarbeiro = new Set<string>()
  for (const v of novas) {
    const k = visita(v.data, v.hora, v.chave)
    doRelatorio.add(k)
    comBarbeiro.add(`${k}|${v.barbeiro_nome.slice(0, 80)}`)
  }
  return gravadas
    .filter((g) => {
      const k = visita(g.data, g.hora ?? '', g.cliente_chave)
      return doRelatorio.has(k) && !comBarbeiro.has(`${k}|${g.barbeiro_nome ?? ''}`)
    })
    .map((g) => g.id)
}

const mediana = (xs: number[]) => {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)
}

const maisComum = <T,>(xs: T[]): T | null => {
  const c = new Map<T, number>()
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1)
  let melhor: T | null = null
  let n = 0
  for (const [k, v] of Array.from(c.entries())) if (v > n) { melhor = k; n = v }
  return melhor
}

const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()

// ─── Base: clientes ─────────────────────────────────────────────────────────

/**
 * Período que os relatórios cobrem. Fora dele não dá para saber se o cliente
 * veio: "não aparece" só quer dizer "não veio" dentro da cobertura.
 */
export interface Cobertura { inicio: string; fim: string; dias: number }

export function coberturaDe(visitas: Visita[]): Cobertura | null {
  if (visitas.length === 0) return null
  let inicio = visitas[0].data
  let fim = visitas[0].data
  for (const v of visitas) {
    if (v.data < inicio) inicio = v.data
    if (v.data > fim) fim = v.data
  }
  return { inicio, fim, dias: diasEntre(inicio, fim) + 1 }
}

/** Junta as visitas por cliente (só nomes que servem para chamar). */
export function montarClientes(visitas: Visita[], hojeIso: string): Cliente[] {
  const por = new Map<string, Visita[]>()
  for (const v of visitas) {
    if (!nomeValido(v.cliente)) continue
    const l = por.get(v.chave) ?? []
    l.push(v)
    por.set(v.chave, l)
  }
  const out: Cliente[] = []
  for (const [chave, vs] of Array.from(por.entries())) {
    vs.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
    // Um dia = uma visita (dois serviços no mesmo dia contam uma vez).
    const dias = Array.from(new Set(vs.map((v) => v.data)))
    const gaps: number[] = []
    for (let i = 1; i < dias.length; i++) gaps.push(diasEntre(dias[i - 1], dias[i]))
    const ultima = dias[dias.length - 1]
    const recentes = vs.filter((v) => diasEntre(v.data, hojeIso) <= 30)
    const prods = vs.filter((v) => v.produtos.length > 0)
    const ultProd = prods[prods.length - 1]
    const porBarbeiro = maisComum(vs.map((v) => v.barbeiro_id ?? `n:${v.barbeiro_nome}`))
    const vb = vs.filter((v) => (v.barbeiro_id ?? `n:${v.barbeiro_nome}`) === porBarbeiro)
    const ref = vb[vb.length - 1] ?? vs[vs.length - 1]
    const horas = vs.map((v) => Number(v.hora.slice(0, 2))).filter((h) => Number.isFinite(h) && h > 0)
    out.push({
      chave,
      nome: nomeProprio(vs[vs.length - 1].cliente),
      visitas: dias.length,
      gasto: Math.round(vs.reduce((s, v) => s + v.valor, 0)),
      gasto30: Math.round(recentes.filter((v) => !v.assinatura).reduce((s, v) => s + v.valor, 0)),
      visitas30: new Set(recentes.map((v) => v.data)).size,
      primeira: dias[0],
      ultima,
      intervalo: mediana(gaps),
      diasSemVir: diasEntre(ultima, hojeIso),
      barbeiroId: ref.barbeiro_id,
      barbeiroNome: ref.barbeiro_nome,
      assinante: vs.some((v) => v.assinatura) && diasEntre(vs.filter((v) => v.assinatura).pop()!.data, hojeIso) <= 60,
      ultimaCompraProduto: ultProd ? { data: ultProd.data, nome: ultProd.produtos[0].n } : null,
      horaComum: maisComum(horas),
      diaSemanaComum: maisComum(dias.map(diaSemana)),
    })
  }
  return out
}

/**
 * Passou do tempo de voltar? Usa o ritmo do próprio cliente (no mínimo 14
 * dias entre vindas e 28 dias de atraso). diasSemVir conta até o fim da
 * cobertura dos relatórios.
 */
export function atrasado(c: Cliente): boolean {
  if (c.visitas < 2 || c.intervalo == null) return false
  const ritmo = Math.max(14, c.intervalo)
  const limite = Math.max(28, Math.round(ritmo * 1.4), ritmo + 7)
  return c.diasSemVir >= limite && c.diasSemVir <= 120
}

/** Cliente novo de verdade: a primeira vinda foi 30+ dias depois do início da cobertura. */
export function ehNovo(c: Cliente, cob: Cobertura): boolean {
  return diasEntre(cob.inicio, c.primeira) >= 30
}

// ─── Textos prontos ─────────────────────────────────────────────────────────

const semanas = (d: number) => (d < 14 ? `${d} dias` : `${Math.round(d / 7)} semanas`)
const ritmoTxt = (c: Cliente) => `costuma vir a cada ${Math.max(14, c.intervalo ?? 14)} dias`

export function textoRetorno(c: Cliente, barbeiro: string, barbearia: string): string {
  return `Oi, ${primeiroNome(c.nome)}! Aqui é ${primeiroNome(barbeiro)}, da ${barbearia}. Já faz ${semanas(c.diasSemVir)} do seu último corte. Quer que eu reserve um horário para você esta semana?`
}

export function textoSegundaVisita(c: Cliente, barbeiro: string, barbearia: string): string {
  return `Oi, ${primeiroNome(c.nome)}! Aqui é ${primeiroNome(barbeiro)}, da ${barbearia}. Foi muito bom te atender. Que tal já deixar o próximo corte marcado? Me fala o melhor dia que eu separo o horário.`
}

export function textoReposicao(c: Cliente, barbeiro: string, produto: string): string {
  return `Oi, ${primeiroNome(c.nome)}! Aqui é ${primeiroNome(barbeiro)}. A ${produto.toLowerCase()} que você levou já deve estar acabando. Quer que eu separe outra para a sua próxima vinda?`
}

export function textoClube(c: Cliente, barbeiro: string): string {
  return `${primeiroNome(c.nome)}, você veio ${c.visitas30} vezes no último mês e gastou ${reais(c.gasto30)}. No clube você paga menos e vem quando quiser. Quer que eu te mostre os planos?`
}

// ─── Agenda do barbeiro (todo dia de manhã) ─────────────────────────────────

export interface ItemAgenda {
  chave: string
  nome: string
  motivo: 'retorno' | 'novo' | 'reposicao' | 'melhor'
  detalhe: string
  texto: string
  clube: boolean
}

/**
 * Até 5 clientes para o barbeiro chamar hoje: melhores clientes atrasados
 * primeiro, depois quem passou do tempo, cliente novo sem 2ª visita e
 * reposição de produto. Quem é candidato ao clube vem marcado.
 */
export function agendaDoBarbeiro(
  barbeiroId: string,
  barbeiroNome: string,
  barbearia: string,
  clientes: Cliente[],
  melhores: Set<string>,
  candidatosClube: Set<string>,
  hojeIso: string,
  cob: Cobertura,
): ItemAgenda[] {
  const meus = clientes.filter((c) => c.barbeiroId === barbeiroId)
  const vistos = new Set<string>()
  const out: ItemAgenda[] = []
  const add = (i: ItemAgenda) => {
    if (vistos.has(i.chave) || out.length >= 5) return
    vistos.add(i.chave)
    out.push(i)
  }
  const atrasados = meus.filter(atrasado).sort((a, b) => b.gasto - a.gasto)
  for (const c of atrasados.filter((c) => melhores.has(c.chave))) {
    add({ chave: c.chave, nome: c.nome, motivo: 'melhor', detalhe: `um dos melhores clientes · ${semanas(c.diasSemVir)} sem vir (${ritmoTxt(c)})`, texto: textoRetorno(c, barbeiroNome, barbearia), clube: candidatosClube.has(c.chave) })
  }
  for (const c of atrasados) {
    add({ chave: c.chave, nome: c.nome, motivo: 'retorno', detalhe: `${semanas(c.diasSemVir)} sem vir (${ritmoTxt(c)})`, texto: textoRetorno(c, barbeiroNome, barbearia), clube: candidatosClube.has(c.chave) })
  }
  for (const c of meus.filter((c) => c.visitas === 1 && ehNovo(c, cob) && c.diasSemVir >= 20 && c.diasSemVir <= 45).sort((a, b) => a.diasSemVir - b.diasSemVir)) {
    add({ chave: c.chave, nome: c.nome, motivo: 'novo', detalhe: `cliente novo, veio uma vez há ${semanas(c.diasSemVir)}`, texto: textoSegundaVisita(c, barbeiroNome, barbearia), clube: false })
  }
  for (const c of meus) {
    const p = c.ultimaCompraProduto
    if (!p) continue
    const d = diasEntre(p.data, hojeIso)
    if (d >= 40 && d <= 50) add({ chave: c.chave, nome: c.nome, motivo: 'reposicao', detalhe: `levou ${p.nome.toLowerCase()} há ${d} dias`, texto: textoReposicao(c, barbeiroNome, p.nome), clube: false })
  }
  return out
}

export function blocosAgenda(itens: ItemAgenda[]): Bloco[] {
  if (itens.length === 0) return []
  const rotulo: Record<ItemAgenda['motivo'], string> = { melhor: '⭐', retorno: '↩', novo: '🆕', reposicao: '🧴' }
  return [
    {
      t: 'lista',
      titulo: 'Clientes para chamar hoje',
      itens: itens.map((i) => `${rotulo[i.motivo]} ${i.nome}: ${i.detalhe}${i.clube ? ' · ofereça o clube' : ''}`),
    },
    ...itens.slice(0, 3).map((i): Bloco => ({ t: 'copiar', titulo: `Mensagem para ${primeiroNome(i.nome)}`, v: i.texto })),
  ]
}

// ─── Horários fracos (para o dono, de manhã) ────────────────────────────────

/**
 * Faixas de hora que costumam ficar vazias neste dia da semana: compara as
 * visitas por hora com a média do dia (últimas semanas). Devolve a faixa
 * mais fraca com 2 horas seguidas, se houver dado suficiente.
 */
export function horarioFraco(visitas: Visita[], diaSem: number): { de: number; ate: number; media: number; mediaDia: number } | null {
  const doDia = visitas.filter((v) => v.hora && diaSemana(v.data) === diaSem)
  const datas = new Set(doDia.map((v) => v.data))
  if (datas.size < 3) return null
  const porHora = new Map<number, number>()
  for (const v of doDia) {
    const h = Number(v.hora.slice(0, 2))
    if (Number.isFinite(h)) porHora.set(h, (porHora.get(h) ?? 0) + 1)
  }
  const horas = Array.from(porHora.keys()).sort((a, b) => a - b)
  if (horas.length < 4) return null
  const abre = horas[0]
  const fecha = horas[horas.length - 1]
  const media = (h: number) => (porHora.get(h) ?? 0) / datas.size
  const mediaDia = Array.from(porHora.values()).reduce((s, n) => s + n, 0) / datas.size / (fecha - abre + 1)
  let melhor: { de: number; ate: number; media: number } | null = null
  for (let h = abre + 1; h < fecha - 1; h++) {
    // Hora sem nenhum atendimento é almoço ou fechado: não conta como vazia.
    if (!porHora.get(h) || !porHora.get(h + 1)) continue
    const m = (media(h) + media(h + 1)) / 2
    if (!melhor || m < melhor.media) melhor = { de: h, ate: h + 2, media: m }
  }
  if (!melhor || melhor.media > mediaDia * 0.6) return null
  return { ...melhor, media: Math.round(melhor.media * 10) / 10, mediaDia: Math.round(mediaDia * 10) / 10 }
}

// ─── Visão semanal do dono: melhores, clube ─────────────────────────────────

export function melhoresClientes(clientes: Cliente[], hojeIso: string, n = 30): Cliente[] {
  return clientes
    .filter((c) => diasEntre(c.ultima, hojeIso) <= 120 && c.visitas >= 2)
    .sort((a, b) => b.gasto - a.gasto)
    .slice(0, n)
}

/** Cliente avulso que veio 3+ vezes em 30 dias, ou gastou mais que o plano. */
export function candidatosAoClube(clientes: Cliente[], precoPlano: number | null): Cliente[] {
  return clientes
    .filter((c) => !c.assinante && c.diasSemVir <= 30 && (c.visitas30 >= 3 || (precoPlano != null && precoPlano > 0 && c.gasto30 >= precoPlano)))
    .sort((a, b) => b.gasto30 - a.gasto30)
}

export interface SaudeClube { ativos: number; sumidos: Cliente[]; usoAlto: Cliente[] }

export function saudeDoClube(clientes: Cliente[]): SaudeClube {
  const assin = clientes.filter((c) => c.assinante)
  return {
    ativos: assin.filter((c) => c.diasSemVir < 30).length,
    sumidos: assin.filter((c) => c.diasSemVir >= 30).sort((a, b) => b.diasSemVir - a.diasSemVir),
    usoAlto: assin.filter((c) => c.visitas30 >= 6).sort((a, b) => b.visitas30 - a.visitas30),
  }
}

export function semanaClientesDono(e: {
  semana: string
  clientes: Cliente[]
  hojeIso: string
  precoPlano: number | null
}): MensagemGerente | null {
  const melhores = melhoresClientes(e.clientes, e.hojeIso)
  const melhoresAtrasados = melhores.filter(atrasado)
  const candidatos = candidatosAoClube(e.clientes, e.precoPlano)
  const clube = saudeDoClube(e.clientes)
  if (melhoresAtrasados.length === 0 && candidatos.length === 0 && clube.sumidos.length === 0 && clube.usoAlto.length === 0) return null
  const blocos: Bloco[] = [{
    t: 'numeros',
    itens: [
      { rotulo: 'Melhores atrasados', valor: String(melhoresAtrasados.length), tom: melhoresAtrasados.length ? 'ruim' : 'bom' },
      { rotulo: 'Candidatos ao clube', valor: String(candidatos.length) },
      { rotulo: 'Assinantes ativos', valor: String(clube.ativos) },
    ],
  }]
  if (melhoresAtrasados.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Melhores clientes que estão atrasando',
      itens: melhoresAtrasados.slice(0, 6).map((c) => `${c.nome} (${primeiroNome(c.barbeiroNome)}): ${c.diasSemVir} dias sem vir, gastou ${reais(c.gasto)}`),
    })
    blocos.push({ t: 'texto', v: '💡 Vale um mimo para os melhores: uma barba por conta da casa ou um produto na próxima vinda. Os barbeiros já receberam a mensagem pronta.' })
  }
  if (candidatos.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Candidatos ao clube',
      itens: candidatos.slice(0, 6).map((c) => `${c.nome} (${primeiroNome(c.barbeiroNome)}): ${c.visitas30} vindas em 30 dias, ${reais(c.gasto30)}`),
    })
  }
  if (clube.sumidos.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Assinantes sumidos (risco de cancelar)',
      itens: clube.sumidos.slice(0, 6).map((c) => `${c.nome}: ${c.diasSemVir} dias sem vir`),
    })
  }
  if (clube.usoAlto.length) {
    blocos.push({
      t: 'lista',
      titulo: 'Assinantes com uso alto (confira se o plano cobre)',
      itens: clube.usoAlto.slice(0, 5).map((c) => `${c.nome}: ${c.visitas30} vindas em 30 dias`),
    })
  }
  const partes = [
    melhoresAtrasados.length ? `${melhoresAtrasados.length} dos seus melhores clientes estão atrasando` : '',
    candidatos.length ? `${candidatos.length} ${candidatos.length === 1 ? 'cliente pode' : 'clientes podem'} entrar no clube` : '',
    clube.sumidos.length ? `${clube.sumidos.length} ${clube.sumidos.length === 1 ? 'assinante sumiu' : 'assinantes sumiram'}` : '',
  ].filter(Boolean)
  return {
    para: 'dono',
    tipo: 'clientes-dono',
    marco: `clientes:${e.semana}`,
    titulo: 'Seus clientes nesta semana',
    corpo: partes.join(', ') + '.',
    blocos,
    acoes: [{ rotulo: 'Ver os clientes', href: '/v2/clientes', principal: true }],
  }
}

// ─── Mensal: clientes novos que voltaram, combo ─────────────────────────────

export interface RetencaoBarbeiro { id: string | null; nome: string; novos: number; voltaram: number }

/** Clientes novos entre 30 e 90 dias antes do fim da cobertura: quantos voltaram, por barbeiro. */
export function retencaoDeNovos(clientes: Cliente[], cob: Cobertura): RetencaoBarbeiro[] {
  const por = new Map<string, RetencaoBarbeiro>()
  for (const c of clientes) {
    const d = diasEntre(c.primeira, cob.fim)
    if (d < 30 || d > 90 || !ehNovo(c, cob)) continue
    const k = c.barbeiroId ?? c.barbeiroNome
    const r = por.get(k) ?? { id: c.barbeiroId, nome: c.barbeiroNome, novos: 0, voltaram: 0 }
    r.novos++
    if (c.visitas >= 2) r.voltaram++
    por.set(k, r)
  }
  return Array.from(por.values()).filter((r) => r.novos >= 3).sort((a, b) => b.voltaram / b.novos - a.voltaram / a.novos)
}

export interface Combo { a: string; b: string; vezes: number; precoA: number; precoB: number; preco: number }

const limparItem = (s: string) => s.replace(/^[-–•*\s]+/, '').replace(/\s+/g, ' ').trim()

/** Par de serviços pagos que mais aparecem juntos na mesma visita. */
export function comboInteligente(visitas: Visita[]): Combo | null {
  const pares = new Map<string, number>()
  const precos = new Map<string, number[]>()
  for (const v of visitas) {
    const pagos = Array.from(new Map(v.servicos.filter((s) => s.v > 0).map((s) => [limparItem(s.n), s.v])).entries())
    for (const [n, val] of pagos) precos.set(n, [...(precos.get(n) ?? []), val])
    for (let i = 0; i < pagos.length; i++) {
      for (let j = i + 1; j < pagos.length; j++) {
        const k = [pagos[i][0], pagos[j][0]].sort().join('§')
        pares.set(k, (pares.get(k) ?? 0) + 1)
      }
    }
  }
  let melhor: [string, number] | null = null
  for (const e of Array.from(pares.entries())) if (!melhor || e[1] > melhor[1]) melhor = e
  if (!melhor || melhor[1] < 8) return null
  const [a, b] = melhor[0].split('§')
  const preco = (n: string) => Math.round(mediana(precos.get(n) ?? [0]) ?? 0)
  const pa = preco(a)
  const pb = preco(b)
  return { a, b, vezes: melhor[1], precoA: pa, precoB: pb, preco: Math.floor(((pa + pb) * 0.9) / 5) * 5 }
}

export function mesClientesDono(e: {
  mes: number
  ano: number
  mesNome: string
  clientes: Cliente[]
  visitas: Visita[]
  cob: Cobertura
}): MensagemGerente | null {
  const ret = retencaoDeNovos(e.clientes, e.cob)
  const combo = comboInteligente(e.visitas.filter((v) => diasEntre(v.data, e.cob.fim) <= 90))
  if (ret.length === 0 && !combo) return null
  const blocos: Bloco[] = []
  if (ret.length) {
    const novos = ret.reduce((s, r) => s + r.novos, 0)
    const voltaram = ret.reduce((s, r) => s + r.voltaram, 0)
    blocos.push({ t: 'numeros', itens: [
      { rotulo: 'Clientes novos (30 a 90 dias)', valor: String(novos) },
      { rotulo: 'Voltaram', valor: `${Math.round((voltaram / novos) * 100)}%`, tom: voltaram / novos >= 0.5 ? 'bom' : 'ruim' },
    ] })
    blocos.push({
      t: 'lista',
      titulo: 'Quanto cada um segura de cliente novo',
      itens: ret.map((r) => `${primeiroNome(r.nome)}: ${r.voltaram} de ${r.novos} voltaram (${Math.round((r.voltaram / r.novos) * 100)}%)`),
    })
    const pior = ret[ret.length - 1]
    if (ret.length > 1 && pior.voltaram / pior.novos < 0.4) {
      blocos.push({ t: 'texto', v: `💡 ${primeiroNome(pior.nome)} segura menos cliente novo. Combine de sempre oferecer o próximo horário antes de o cliente sair da cadeira.` })
    }
  }
  if (combo) {
    blocos.push({
      t: 'texto',
      v: `✂️ Combo inteligente: ${combo.a} + ${combo.b} saíram juntos ${combo.vezes} vezes nos últimos 3 meses. Separados: ${reais(combo.precoA + combo.precoB)}. Combo sugerido: ${reais(combo.preco)}.`,
    })
    blocos.push({ t: 'copiar', titulo: 'Frase para oferecer o combo', v: `Hoje tem o combo ${combo.a.toLowerCase()} + ${combo.b.toLowerCase()} por ${reais(combo.preco)}. Quer aproveitar e já fazer os dois?` })
  }
  return {
    para: 'dono',
    tipo: 'novos-dono',
    marco: `novos:${e.ano}-${e.mes}`,
    titulo: ret.length ? 'Clientes novos: quem voltou' : 'Combo sugerido para o mês',
    corpo: ret.length
      ? 'Quanto dos clientes novos dos últimos meses voltou para a segunda visita, por barbeiro.'
      : 'Serviços que os clientes já fazem juntos viram um combo com preço pronto.',
    blocos,
    acoes: [{ rotulo: 'Ver os clientes', href: '/v2/clientes', principal: true }],
  }
}
