/**
 * Mensagens para clientes pelo WhatsApp da barbearia: quem entra em cada
 * público, o texto com o nome de cada um e o resultado (quem voltou depois
 * da mensagem). O BarberMeta não manda nada sozinho: o dono toca em cada
 * envio e o WhatsApp abre com a mensagem pronta.
 *
 * Tudo aqui é conta feita no código.
 */
import {
  atrasado, ehNovo, candidatosAoClube, diasEntre,
  type Cliente, type Cobertura, type Visita,
} from './clientes'
import { reais, primeiroNome } from './formato'

export type Publico = 'sumidos' | 'novos' | 'clube' | 'campanha'

export const PUBLICOS: Publico[] = ['sumidos', 'novos', 'clube', 'campanha']

export interface InfoPublico {
  titulo: string
  sub: string
  modelo: string
}

export const RODAPE_SAIR = 'Se não quiser receber mais mensagens, é só responder SAIR.'

/** Não manda de novo para quem recebeu nos últimos dias. */
export const DIAS_SEM_REPETIR = 14

export function infoPublico(p: Publico, preco: number | null): InfoPublico {
  switch (p) {
    case 'sumidos':
      return {
        titulo: 'Sumidos',
        sub: 'Passaram do tempo de voltar, pelo ritmo de cada um. Os que mais gastam vêm primeiro.',
        modelo: 'Oi, {nome}! Aqui é da {barbearia}. Já faz {tempo} do seu último corte com o {barbeiro}. Bora deixar o visual em dia? Me fala o melhor dia e horário que eu já separo pra você.',
      }
    case 'novos':
      return {
        titulo: 'Novos que não voltaram',
        sub: 'Vieram uma vez só, entre 2 semanas e 2 meses atrás.',
        modelo: 'Oi, {nome}! Aqui é da {barbearia}. Foi muito bom te receber aqui com o {barbeiro}. Que tal já deixar o próximo corte marcado? Me fala o melhor dia que eu separo o horário.',
      }
    case 'clube':
      return {
        titulo: 'Candidatos ao clube',
        sub: preco ? `Vieram 3 vezes ou mais em 30 dias, ou gastaram mais que o plano de ${reais(preco)}.` : 'Vieram 3 vezes ou mais nos últimos 30 dias.',
        modelo: preco
          ? 'Oi, {nome}! Aqui é da {barbearia}. No último mês você veio {vezes} vezes e gastou {gasto}. No nosso clube você paga {preco} por mês e vem quando quiser. Quer que eu te mostre os planos?'
          : 'Oi, {nome}! Aqui é da {barbearia}. No último mês você veio {vezes} vezes e gastou {gasto}. No nosso clube você paga um valor fixo por mês e vem quando quiser. Quer que eu te mostre os planos?',
      }
    case 'campanha':
      return {
        titulo: 'Campanha',
        sub: 'Todos os clientes com telefone, ou só os do clube ou os avulsos. Bom para datas fortes e novidades.',
        modelo: 'Oi, {nome}! Aqui é da {barbearia}. Fim de ano chegando e a agenda já está enchendo! Garanta o seu horário para as festas: me fala o melhor dia que eu separo pra você.',
      }
  }
}

/** Ideias de texto para a campanha (o dono edita antes de começar). */
export const IDEIAS_CAMPANHA: { titulo: string; texto: string }[] = [
  { titulo: 'Fim de ano', texto: 'Oi, {nome}! Aqui é da {barbearia}. Fim de ano chegando e a agenda já está enchendo! Garanta o seu horário para as festas: me fala o melhor dia que eu separo pra você.' },
  { titulo: 'Clube', texto: 'Oi, {nome}! Aqui é da {barbearia}. Sabia que no nosso clube você corta quando quiser pagando um valor fixo por mês? Quer que eu te mande os planos?' },
  { titulo: 'Horário vago', texto: 'Oi, {nome}! Aqui é da {barbearia}. Abriram uns horários esta semana. Quer aproveitar? Me fala o dia que eu separo.' },
  { titulo: 'Novidade', texto: 'Oi, {nome}! Aqui é da {barbearia}. Chegou novidade por aqui e lembrei de você. Passa para conhecer! Quer que eu reserve um horário?' },
]

export interface ContatoCliente {
  id: string
  telefone: string
  nome: string
  chave: string
  ultimo: string | null
  naoEnviar: boolean
}

export interface Alvo {
  chave: string
  nome: string
  barbeiro: string
  detalhe: string
  /** Telefones possíveis (mais de um = nome repetido na lista do sistema). */
  telefones: { telefone: string; ultimo: string | null }[]
  vars: Record<string, string>
  clube: boolean
}

export interface ListaPublico {
  publico: Publico
  alvos: Alvo[]
  /** Clientes do público sem telefone na lista do sistema. */
  semTelefone: number
  /** Já receberam mensagem nos últimos dias. */
  recentes: number
  /** Pediram para não receber. */
  sairam: number
}

const tempo = (d: number) => (d < 14 ? `${d} dias` : d < 60 ? `${Math.round(d / 7)} semanas` : `${Math.round(d / 30)} meses`)

function varsDe(c: Cliente | null, nome: string, barbearia: string, preco: number | null): Record<string, string> {
  return {
    nome: primeiroNome(c?.nome ?? nome),
    barbearia,
    barbeiro: primeiroNome(c?.barbeiroNome ?? '') || 'nosso barbeiro',
    tempo: c ? tempo(c.diasSemVir) : 'um tempo',
    vezes: String(c?.visitas30 ?? 0),
    gasto: reais(c?.gasto30 ?? 0),
    preco: preco ? reais(preco) : 'um valor fixo',
  }
}

/** Troca {nome}, {barbeiro}... pelo valor de cada cliente. */
export function preencher(modelo: string, vars: Record<string, string>): string {
  return modelo.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m)).replace(/[ \t]+\n/g, '\n').trim()
}

export function textoFinal(modelo: string, vars: Record<string, string>, comSair: boolean): string {
  const t = preencher(modelo, vars)
  return comSair ? `${t}\n\n${RODAPE_SAIR}` : t
}

/** Link que abre o WhatsApp com a mensagem pronta para o número. */
export function linkWhats(telefone: string, texto: string): string {
  return `https://wa.me/${telefone}?text=${encodeURIComponent(texto)}`
}

/**
 * Clientes de cada público, com o telefone da lista do sistema. Fica de fora
 * quem pediu para sair e quem recebeu mensagem nos últimos 14 dias.
 * `clientes` vem de montarClientes(visitas, cob.fim).
 */
export function montarPublicos(e: {
  clientes: Cliente[]
  cob: Cobertura | null
  preco: number | null
  contatos: ContatoCliente[]
  recentes: Set<string>
  barbearia: string
  filtroCampanha?: 'todos' | 'clube' | 'avulsos'
}): Record<Publico, ListaPublico> {
  const porChave = new Map<string, ContatoCliente[]>()
  for (const ct of e.contatos) porChave.set(ct.chave, [...(porChave.get(ct.chave) ?? []), ct])

  const montar = (publico: Publico, lista: { c: Cliente | null; chave: string; nome: string; detalhe: string }[]): ListaPublico => {
    const out: ListaPublico = { publico, alvos: [], semTelefone: 0, recentes: 0, sairam: 0 }
    for (const { c, chave, nome, detalhe } of lista) {
      const cts = porChave.get(chave) ?? []
      if (cts.length === 0) { out.semTelefone++; continue }
      const livres = cts.filter((x) => !x.naoEnviar)
      if (livres.length === 0) { out.sairam++; continue }
      if (e.recentes.has(chave)) { out.recentes++; continue }
      out.alvos.push({
        chave,
        nome: c?.nome ?? livres[0].nome,
        barbeiro: c?.barbeiroNome ?? '',
        detalhe,
        telefones: livres
          .slice()
          .sort((a, b) => (b.ultimo ?? '').localeCompare(a.ultimo ?? ''))
          .map((x) => ({ telefone: x.telefone, ultimo: x.ultimo })),
        vars: varsDe(c, livres[0].nome, e.barbearia, e.preco),
        clube: !!c?.assinante,
      })
    }
    return out
  }

  const quem = (c: Cliente) => primeiroNome(c.barbeiroNome) || '—'
  const comHistorico = e.cob != null && e.clientes.length > 0
  const curto = !e.cob || e.cob.dias < 28

  const sumidos = comHistorico && !curto
    ? e.clientes.filter(atrasado).sort((a, b) => b.gasto - a.gasto)
        .map((c) => ({ c, chave: c.chave, nome: c.nome, detalhe: `${quem(c)} · ${c.diasSemVir} dias sem vir · ${c.assinante ? 'clube' : reais(c.gasto)}` }))
    : []

  const novos = comHistorico
    ? e.clientes.filter((c) => c.visitas === 1 && ehNovo(c, e.cob!) && c.diasSemVir >= 15 && c.diasSemVir <= 60)
        .sort((a, b) => a.diasSemVir - b.diasSemVir)
        .map((c) => ({ c, chave: c.chave, nome: c.nome, detalhe: `${quem(c)} · veio há ${c.diasSemVir} dias` }))
    : []

  const clube = comHistorico
    ? candidatosAoClube(e.clientes, e.preco)
        .map((c) => ({ c, chave: c.chave, nome: c.nome, detalhe: `${quem(c)} · ${c.visitas30}× em 30 dias · ${reais(c.gasto30)}` }))
    : []

  // Campanha: todo mundo com telefone (com ou sem histórico), uma vez por cliente.
  const porCliente = new Map(e.clientes.map((c) => [c.chave, c]))
  const filtro = e.filtroCampanha ?? 'todos'
  const campanha = Array.from(porChave.keys())
    .map((chave) => {
      const c = porCliente.get(chave) ?? null
      const ct = porChave.get(chave)![0]
      return { c, chave, nome: c?.nome ?? ct.nome, detalhe: c ? `${quem(c)} · última vez há ${c.diasSemVir} dias${c.assinante ? ' · clube' : ''}` : `sem histórico${ct.ultimo ? ` · último agendamento ${ct.ultimo.slice(8, 10)}/${ct.ultimo.slice(5, 7)}` : ''}` }
    })
    .filter((x) => (filtro === 'clube' ? !!x.c?.assinante : filtro === 'avulsos' ? !x.c?.assinante : true))
    .sort((a, b) => (a.c?.diasSemVir ?? 9999) - (b.c?.diasSemVir ?? 9999))

  return {
    sumidos: montar('sumidos', sumidos),
    novos: montar('novos', novos),
    clube: montar('clube', clube),
    campanha: montar('campanha', campanha),
  }
}

// ─── Resultado: quem voltou depois da mensagem ──────────────────────────────

export interface EnvioFeito { chave: string; enviadoEm: string }

export interface Resultado {
  enviados: number
  voltaram: number
  valor: number
  /** Até onde os relatórios vão (depois disso não dá para saber quem veio). */
  ate: string | null
  /** Enviados depois do último relatório: ainda sem como saber. */
  aguardando: number
}

/**
 * Voltou = veio do dia seguinte à mensagem até 30 dias depois (pelos
 * relatórios que o dono subiu).
 */
export function resultadoDisparo(envios: EnvioFeito[], visitas: Visita[], fimCobertura: string | null): Resultado {
  const porChave = new Map<string, Visita[]>()
  for (const v of visitas) porChave.set(v.chave, [...(porChave.get(v.chave) ?? []), v])
  let voltaram = 0
  let valor = 0
  let aguardando = 0
  for (const e of envios) {
    const dia = e.enviadoEm.slice(0, 10)
    if (!fimCobertura || fimCobertura < dia) { aguardando++; continue }
    // Conta do dia seguinte ao envio até 30 dias depois.
    const valem = (porChave.get(e.chave) ?? []).filter((v) => v.data > dia && diasEntre(dia, v.data) <= 30)
    if (valem.length) {
      voltaram++
      valor += valem.reduce((s, v) => s + v.valor, 0)
    }
  }
  return { enviados: envios.length, voltaram, valor: Math.round(valor), ate: fimCobertura, aguardando }
}
