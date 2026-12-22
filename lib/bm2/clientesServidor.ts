/**
 * Clientes e agenda no servidor: guarda as visitas lidas dos relatórios e
 * monta as mensagens do gerente (agenda do barbeiro, horários fracos,
 * semana dos clientes, clientes novos e combo).
 */
import type { LinhaLida, TipoItem } from './arquivoReceita'
import { idDaEquipe } from './arquivoReceita'
import { tipoPeloNome } from './raioX'
import { normalizar } from './arquivoPartes'
import type { MensagemGerente, Bloco } from './gerente'
import type { PainelDono } from './dono'
import { nomeDoMes } from './formato'
import {
  chaveCliente, nomeValido, montarClientes, melhoresClientes, candidatosAoClube, atrasado,
  agendaDoBarbeiro, blocosAgenda, horarioFraco, semanaClientesDono, mesClientesDono, coberturaDe, diasEntre, visitasTrocadasDeBarbeiro,
  type Visita, type ItemVisita,
} from './clientes'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

/** "DD/MM" ou "DD/MM/AAAA" → AAAA-MM-DD; sem ano, o mais recente até hoje. */
export function dataDaVisita(data: string, hojeIso: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/.exec((data ?? '').trim())
  if (!m) return null
  const dia = Number(m[1])
  const mes = Number(m[2])
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null
  const iso = (a: number) => `${a}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
  if (m[3]) return iso(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]))
  const ano = Number(hojeIso.slice(0, 4))
  return iso(ano) <= hojeIso ? iso(ano) : iso(ano - 1)
}

const ehClube = (item: string) => /\b(clube|assinatura|assinante|plano)\b/i.test(item)

/**
 * Linhas do relatório → visitas (uma por cliente, dia, hora e barbeiro).
 * Só entram linhas com o nome do cliente.
 */
export function visitasDasLinhas(
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  hojeIso: string,
): Visita[] {
  const por = new Map<string, Visita>()
  for (const l of linhas) {
    if (!l.visita) continue
    const [hora, ...resto] = l.visita.split('|')
    const cliente = resto.join('|').replace(/\s+/g, ' ').trim()
    if (!cliente || !nomeValido(cliente)) continue
    const data = dataDaVisita(l.data, hojeIso)
    if (!data || data > hojeIso) continue
    // A coluna "Serviço" marca tudo como serviço; o nome que diz produto ou
    // clube (pomada, assinatura...) vale mais, como no raio-x.
    const peloNome = tipoPeloNome(l.item)
    const tipo = l.tipo === 'servico' && peloNome !== 'servico' ? peloNome : l.tipo ?? tipos.get(normalizar(l.item)) ?? 'servico'
    if (tipo === 'ignorar' || l.valor < 0) continue
    const chave = chaveCliente(cliente)
    const barbeiroNome = l.prof.trim()
    const k = `${data}|${hora}|${chave}|${barbeiroNome}`
    const v = por.get(k) ?? {
      data, hora: hora.slice(0, 5), cliente, chave,
      barbeiro_id: idDaEquipe(barbeiroNome, equipe) || null,
      barbeiro_nome: barbeiroNome,
      servicos: [] as ItemVisita[], produtos: [] as ItemVisita[], valor: 0, assinatura: false,
    }
    const item = { n: l.item.trim().slice(0, 80), v: Math.round(l.valor * 100) / 100 }
    // Linha sem o nome do serviço ("assinatura" no lugar do preço): só marca a visita do clube.
    if (!item.n && item.v === 0) {
      if (l.clube) v.assinatura = true
      por.set(k, v)
      continue
    }
    if (tipo === 'produto') v.produtos.push(item)
    else v.servicos.push(item)
    v.valor = Math.round((v.valor + l.valor) * 100) / 100
    if (tipo === 'assinatura' || l.clube || (l.valor === 0 && ehClube(l.item))) v.assinatura = true
    por.set(k, v)
  }
  // Visita só com serviço sem valor (o relatório escreve "assinatura" no
  // lugar do preço): é cliente do clube.
  for (const v of Array.from(por.values())) {
    if (!v.assinatura && v.valor === 0 && v.servicos.length > 0 && v.produtos.length === 0) v.assinatura = true
  }
  return Array.from(por.values())
}

/** Grava as visitas do relatório (repetir o mesmo relatório não duplica). */
export async function guardarVisitas(
  admin: Admin,
  barbeariaId: string,
  linhas: LinhaLida[],
  tipos: Map<string, TipoItem>,
  equipe: { id: string; nome: string }[],
  hojeIso: string,
): Promise<number> {
  const vs = visitasDasLinhas(linhas, tipos, equipe, hojeIso)
  if (vs.length === 0) return 0
  await tirarVisitasTrocadas(admin, barbeariaId, vs)
  let n = 0
  for (let i = 0; i < vs.length; i += 500) {
    const lote = vs.slice(i, i + 500).map((v) => ({
      barbearia_id: barbeariaId,
      data: v.data,
      hora: v.hora,
      cliente: v.cliente.slice(0, 120),
      cliente_chave: v.chave.slice(0, 120),
      barbeiro_id: v.barbeiro_id,
      barbeiro_nome: v.barbeiro_nome.slice(0, 80),
      servicos: v.servicos,
      produtos: v.produtos,
      valor: v.valor,
      assinatura: v.assinatura,
    }))
    const { error } = await admin.from('bm2_visitas')
      .upsert(lote, { onConflict: 'barbearia_id,data,hora,cliente_chave,barbeiro_nome', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
    n += lote.length
  }
  return n
}

/**
 * Tira as visitas gravadas que o relatório novo mostra com outro barbeiro
 * (relatório lido errado antes), no período que o relatório cobre.
 */
async function tirarVisitasTrocadas(admin: Admin, barbeariaId: string, vs: Visita[]): Promise<number> {
  const datas = vs.map((v) => v.data).sort()
  const gravadas: { id: string; data: string; hora: string | null; cliente_chave: string; barbeiro_nome: string | null }[] = []
  for (let de = 0; de < 50_000; de += 1000) {
    const { data, error } = await admin.from('bm2_visitas')
      .select('id, data, hora, cliente_chave, barbeiro_nome')
      .eq('barbearia_id', barbeariaId).gte('data', datas[0]).lte('data', datas[datas.length - 1])
      .order('id', { ascending: true })
      .range(de, de + 999)
    if (error) throw new Error(error.message)
    const pagina = (data ?? []) as typeof gravadas
    gravadas.push(...pagina)
    if (pagina.length < 1000) break
  }
  const sair = visitasTrocadasDeBarbeiro(vs, gravadas)
  for (let i = 0; i < sair.length; i += 200) {
    const { error } = await admin.from('bm2_visitas').delete().eq('barbearia_id', barbeariaId).in('id', sair.slice(i, i + 200))
    if (error) throw new Error(error.message)
  }
  return sair.length
}

/** Visitas desde uma data (paginado; até 20 mil). */
export async function lerVisitas(admin: Admin, barbeariaId: string, desdeIso: string): Promise<Visita[]> {
  const out: Visita[] = []
  for (let de = 0; de < 20_000; de += 1000) {
    const { data, error } = await admin.from('bm2_visitas')
      .select('data, hora, cliente, cliente_chave, barbeiro_id, barbeiro_nome, servicos, produtos, valor, assinatura')
      .eq('barbearia_id', barbeariaId).gte('data', desdeIso)
      .order('data', { ascending: true }).order('id', { ascending: true })
      .range(de, de + 999)
    if (error) throw new Error(error.message)
    const linhas = (data ?? []) as {
      data: string; hora: string; cliente: string; cliente_chave: string; barbeiro_id: string | null; barbeiro_nome: string
      servicos: ItemVisita[] | null; produtos: ItemVisita[] | null; valor: number | string; assinatura: boolean
    }[]
    for (const r of linhas) {
      out.push({
        data: r.data, hora: r.hora ?? '', cliente: r.cliente, chave: r.cliente_chave,
        barbeiro_id: r.barbeiro_id, barbeiro_nome: r.barbeiro_nome ?? '',
        servicos: r.servicos ?? [], produtos: r.produtos ?? [], valor: Number(r.valor) || 0, assinatura: !!r.assinatura,
      })
    }
    if (linhas.length < 1000) break
  }
  return out
}

/** Preço do plano mais barato do clube, se o dono cadastrou. */
export async function precoDoPlano(admin: Admin, barbeariaId: string): Promise<number | null> {
  const { data } = await admin.from('bm2_clube').select('valor').eq('barbearia_id', barbeariaId).gt('valor', 0).order('valor', { ascending: true }).limit(1)
  const v = Number((data ?? [])[0]?.valor)
  return Number.isFinite(v) && v > 0 ? v : null
}

const menosDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/** Semana ISO "AAAA-Wnn" (para não repetir a mensagem semanal). */
export function semanaIso(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  const dia = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dia + 3)
  const primeiraQuinta = new Date(Date.UTC(d.getUTCFullYear(), 0, 4))
  const n = 1 + Math.round(((d.getTime() - primeiraQuinta.getTime()) / 86_400_000 - 3 + ((primeiraQuinta.getUTCDay() + 6) % 7)) / 7)
  return `${d.getUTCFullYear()}-W${String(n).padStart(2, '0')}`
}

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

/**
 * Mensagens de clientes do dia. Só roda quando a barbearia tem visitas nos
 * últimos 120 dias (alguém subiu o relatório com o nome dos clientes).
 */
export async function acrescentarClientes(admin: Admin, p: PainelDono, msgs: MensagemGerente[]): Promise<void> {
  const cal = p.calendario
  const hojeIso = cal.hojeIso
  const visitas = await lerVisitas(admin, p.barbearia.id, menosDias(hojeIso, 180))
  const cob = coberturaDe(visitas)
  if (!cob) return
  // Quanto tempo desde o último relatório: com dado velho, não dá para dizer
  // quem está atrasado hoje.
  const idade = diasEntre(cob.fim, hojeIso)
  if (idade > 14) return
  // Contas até o fim da cobertura (depois dela não se sabe quem veio).
  const clientes = montarClientes(visitas, cob.fim)
  if (clientes.length === 0) return
  const preco = await precoDoPlano(admin, p.barbearia.id)
  const melhores = new Set(melhoresClientes(clientes, cob.fim).map((c) => c.chave))
  const candidatos = new Set(candidatosAoClube(clientes, preco).map((c) => c.chave))
  const aberto = cal.indiceHoje >= 0 && !!cal.dias[cal.indiceHoje]?.aberto

  // 1. Agenda de cada barbeiro (dia aberto, relatório da última semana):
  //    junta na mensagem da manhã. Precisa de 4+ semanas de relatório.
  if (aberto && idade <= 7 && cob.dias >= 28) {
    for (const b of p.equipe) {
      const itens = agendaDoBarbeiro(b.id, b.nome, p.barbearia.nome, clientes, melhores, candidatos, cob.fim, cob)
      const blocos = blocosAgenda(itens)
      if (blocos.length === 0) continue
      const manha = msgs.find((m) => m.para === b.id && m.tipo === 'manha-barbeiro')
      if (manha) {
        manha.blocos.push(...blocos)
      } else {
        msgs.push({
          para: b.id,
          tipo: 'clientes-barbeiro',
          marco: `cli:${hojeIso}`,
          titulo: `${itens.length} ${itens.length === 1 ? 'cliente' : 'clientes'} para chamar hoje`,
          corpo: 'Clientes que já passaram do tempo de voltar. A mensagem está pronta para copiar e mandar do seu WhatsApp.',
          blocos,
          acoes: [],
        })
      }
    }
  }

  // 2. Horário que costuma ficar vazio hoje (na manhã do dono).
  if (aberto) {
    const dia = new Date(`${hojeIso}T12:00:00Z`).getUTCDay()
    const fraco = horarioFraco(visitas.filter((v) => v.data >= menosDias(hojeIso, 56)), dia)
    const manha = msgs.find((m) => m.para === 'dono' && m.tipo === 'manha-dono')
    if (fraco && manha) {
      const chamar = clientes.filter((c) => atrasado(c) && c.horaComum != null && c.horaComum >= fraco.de && c.horaComum < fraco.ate).length
      const bloco: Bloco = {
        t: 'texto',
        v: `🕐 ${DIAS[dia][0].toUpperCase() + DIAS[dia].slice(1)} costuma ter pouco movimento das ${fraco.de}h às ${fraco.ate}h (média de ${String(fraco.media).replace('.', ',')} atendimentos por hora, contra ${String(fraco.mediaDia).replace('.', ',')} no resto do dia).${chamar ? ` ${chamar} ${chamar === 1 ? 'cliente atrasado costuma' : 'clientes atrasados costumam'} vir nesse horário, e os barbeiros já receberam a lista.` : ''}`,
      }
      manha.blocos.push(bloco)
    }
  }

  // 3. Segunda: semana dos clientes (melhores atrasados, clube).
  if (new Date(`${hojeIso}T12:00:00Z`).getUTCDay() === 1 && cob.dias >= 28) {
    const m = semanaClientesDono({ semana: semanaIso(hojeIso), clientes, hojeIso: cob.fim, precoPlano: preco })
    if (m) msgs.push(m)
  }

  // 4. Começo do mês: clientes novos que voltaram e combo.
  if (cal.indiceHoje >= 0 && cal.indiceHoje <= 4) {
    const m = mesClientesDono({ mes: p.ciclo.mes, ano: p.ciclo.ano, mesNome: nomeDoMes(p.ciclo.mes), clientes, visitas, cob })
    if (m) msgs.push(m)
  }
}

/** Apaga todas as visitas guardadas da barbearia (pedido do dono). */
export async function apagarVisitas(admin: Admin, barbeariaId: string): Promise<void> {
  const { error } = await admin.from('bm2_visitas').delete().eq('barbearia_id', barbeariaId)
  if (error) throw new Error(error.message)
}
