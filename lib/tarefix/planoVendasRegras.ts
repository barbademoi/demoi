import { anoMesDe, diaDaSemana, minutosDeHorario } from '@/lib/tarefix/datas'

/** Regras puras do plano de vendas (servem no servidor e no navegador). */

export type ItemPlano = {
  id: string
  empresa_id: string
  colaborador_id: string
  titulo: string
  dica: string | null
  tipo: 'dia' | 'mes'
  dias_semana: number[]
  meta_mes: number | null
  ativo: boolean
  ordem: number
}

export type ConfigPlano = {
  colaborador_id: string
  empresa_id: string
  lembrete_ativo: boolean
  hora_inicio: string // 'HH:MM' ou 'HH:MM:SS'
  hora_fim: string
  dias_semana: number[]
}

export type ItemTela = {
  id: string
  titulo: string
  dica: string | null
  tipo: 'dia' | 'mes'
  meta: number // 'dia' = 1
  feitas: number // 'dia' = hoje; 'mes' = no mês
  hoje: number // vendas registradas hoje (para desfazer)
}

export type PlanoTela = {
  itens: ItemTela[] // o que mostrar hoje (pendentes e os do dia já vendidos)
  batidasMes: { id: string; titulo: string; meta: number }[] // cotas do mês já batidas (somem da lista)
  lembrete: { ativo: boolean; inicio: string; fim: string } | null
}

export const CONFIG_PADRAO = { lembrete_ativo: true, hora_inicio: '09:00', hora_fim: '19:00', dias_semana: [1, 2, 3, 4, 5, 6] }

const hhmm = (t: string) => t.slice(0, 5)

/** O item vale hoje? ('dia' respeita os dias da semana; vazio = todos.) */
export function valeHoje(item: Pick<ItemPlano, 'tipo' | 'dias_semana' | 'ativo'>, hoje: string): boolean {
  if (!item.ativo) return false
  if (item.tipo === 'mes') return true
  return item.dias_semana.length === 0 || item.dias_semana.includes(diaDaSemana(hoje))
}

/** Monta o plano do dia a partir dos itens e das vendas do mês. */
export function montarPlano(itens: ItemPlano[], registros: { item_id: string; data: string }[], cfg: ConfigPlano | null, hoje: string): PlanoTela | null {
  const ativos = itens.filter((i) => valeHoje(i, hoje)).sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo))
  if (!ativos.length) return null
  const mes = anoMesDe(hoje)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes)
  const lista: ItemTela[] = []
  const batidas: PlanoTela['batidasMes'] = []
  for (const i of ativos) {
    const hojeN = doMes.filter((r) => r.item_id === i.id && r.data === hoje).length
    if (i.tipo === 'dia') {
      lista.push({ id: i.id, titulo: i.titulo, dica: i.dica, tipo: 'dia', meta: 1, feitas: Math.min(hojeN, 1), hoje: hojeN })
    } else {
      const meta = Math.max(1, i.meta_mes ?? 1)
      const feitas = doMes.filter((r) => r.item_id === i.id).length
      if (feitas >= meta) batidas.push({ id: i.id, titulo: i.titulo, meta })
      else lista.push({ id: i.id, titulo: i.titulo, dica: i.dica, tipo: 'mes', meta, feitas, hoje: hojeN })
    }
  }
  const c = cfg ?? null
  return { itens: lista, batidasMes: batidas, lembrete: c ? { ativo: c.lembrete_ativo, inicio: hhmm(c.hora_inicio), fim: hhmm(c.hora_fim) } : null }
}

/** Pendentes = o que ainda falta oferecer/vender hoje (para o lembrete). */
export function pendentes(p: PlanoTela | null): ItemTela[] {
  return (p?.itens ?? []).filter((i) => i.feitas < i.meta)
}

/**
 * Lembrete de hora em hora: devolve a hora "cheia" a avisar agora (ou null).
 * Avisa no começo de cada hora dentro da janela [início, fim), nos dias do plano.
 */
export function horaDoLembrete(cfg: Pick<ConfigPlano, 'lembrete_ativo' | 'hora_inicio' | 'hora_fim' | 'dias_semana'>, hoje: string, minutosDoDia: number, toleranciaMin = 10): number | null {
  if (!cfg.lembrete_ativo) return null
  if (cfg.dias_semana.length && !cfg.dias_semana.includes(diaDaSemana(hoje))) return null
  const ini = minutosDeHorario(hhmm(cfg.hora_inicio))
  const fim = minutosDeHorario(hhmm(cfg.hora_fim))
  if (minutosDoDia < ini || minutosDoDia >= fim) return null
  // marcos: início, início+60, início+120… (respeita início "quebrado", ex.: 09:30)
  const desde = minutosDoDia - ini
  if (desde % 60 >= toleranciaMin) return null
  return Math.floor(desde / 60)
}

/** Qual serviço lembrar nesta hora (vai alternando entre os pendentes). */
export function escolherLembrete(lista: ItemTela[], indiceHora: number): ItemTela | null {
  if (!lista.length) return null
  return lista[indiceHora % lista.length]
}

/** Linha do plano no painel do dono (cartão do colaborador). */
export type ResumoVenda = { id: string; titulo: string; tipo: 'dia' | 'mes'; meta: number; feitas: number; noDia: number }

/**
 * Andamento do plano no dia exibido: metas do mês (vendidas no mês até aquele
 * dia) e os serviços do dia que valiam naquele dia.
 */
export function resumoVendas(itens: ItemPlano[], registros: { item_id: string; data: string }[], dia: string): ResumoVenda[] {
  const mes = anoMesDe(dia)
  const doMes = registros.filter((r) => anoMesDe(r.data) === mes && r.data <= dia)
  return itens
    .filter((i) => valeHoje(i, dia))
    .sort((a, b) => Number(a.tipo === 'mes') - Number(b.tipo === 'mes') || a.ordem - b.ordem || a.titulo.localeCompare(b.titulo))
    .map((i) => {
      const noDia = doMes.filter((r) => r.item_id === i.id && r.data === dia).length
      return i.tipo === 'mes'
        ? { id: i.id, titulo: i.titulo, tipo: 'mes' as const, meta: Math.max(1, i.meta_mes ?? 1), feitas: doMes.filter((r) => r.item_id === i.id).length, noDia }
        : { id: i.id, titulo: i.titulo, tipo: 'dia' as const, meta: 1, feitas: Math.min(noDia, 1), noDia }
    })
}

/** Linha do plano no fechamento do mês (tela Mês do dono). */
export type ResumoVendaMes = { id: string; titulo: string; tipo: 'dia' | 'mes'; meta: number; feitas: number }

/**
 * Andamento do mês: metas do mês (vendidas / meta) e serviços do dia (dias em
 * que vendeu / dias em que valia, até `ate`). Entram os itens ativos e os que
 * tiveram venda no mês (mesmo se pausados depois).
 */
export function resumoVendasMes(itens: ItemPlano[], registros: { item_id: string; data: string }[], anoMes: string, ate: string): ResumoVendaMes[] {
  const doMes = registros.filter((r) => anoMesDe(r.data) === anoMes && r.data <= ate)
  const [a, m] = anoMes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const dias: string[] = []
  for (let d = 1; d <= ultimo; d++) {
    const data = `${anoMes}-${String(d).padStart(2, '0')}`
    if (data <= ate) dias.push(data)
  }
  return itens
    .filter((i) => i.ativo || doMes.some((r) => r.item_id === i.id))
    .sort((x, y) => Number(x.tipo === 'mes') - Number(y.tipo === 'mes') || x.ordem - y.ordem || x.titulo.localeCompare(y.titulo))
    .map((i) => {
      const dele = doMes.filter((r) => r.item_id === i.id)
      if (i.tipo === 'mes') return { id: i.id, titulo: i.titulo, tipo: 'mes' as const, meta: Math.max(1, i.meta_mes ?? 1), feitas: dele.length }
      const valia = dias.filter((d) => valeHoje({ ...i, ativo: true }, d))
      const vendidos = new Set(dele.map((r) => r.data))
      return { id: i.id, titulo: i.titulo, tipo: 'dia' as const, meta: valia.length, feitas: valia.filter((d) => vendidos.has(d)).length }
    })
    .filter((r) => r.meta > 0 || r.feitas > 0)
}
