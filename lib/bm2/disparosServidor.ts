/**
 * Telefones dos clientes e filas de mensagens no servidor (tabelas
 * bm2_contatos, bm2_disparos e bm2_disparo_envios). Só o dono da barbearia
 * chega aqui, pelas ações de /v2/clientes/mensagens.
 */
import type { ContatoLido } from './contatos'
import type { ContatoCliente, Publico, EnvioFeito } from './disparos'
import { DIAS_SEM_REPETIR } from './disparos'
import { coberturaDe, montarClientes, type Cliente, type Cobertura, type Visita } from './clientes'
import { lerVisitas, precoDoPlano } from './clientesServidor'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

export async function lerContatos(admin: Admin, barbeariaId: string): Promise<ContatoCliente[]> {
  const out: ContatoCliente[] = []
  for (let de = 0; de < 30_000; de += 1000) {
    const { data, error } = await admin.from('bm2_contatos')
      .select('id, telefone, nome, cliente_chave, ultimo_agendamento, nao_enviar')
      .eq('barbearia_id', barbeariaId)
      .order('id', { ascending: true })
      .range(de, de + 999)
    if (error) throw new Error(error.message)
    const linhas = (data ?? []) as { id: string; telefone: string; nome: string; cliente_chave: string; ultimo_agendamento: string | null; nao_enviar: boolean }[]
    for (const r of linhas) {
      out.push({ id: r.id, telefone: r.telefone, nome: r.nome, chave: r.cliente_chave, ultimo: r.ultimo_agendamento, naoEnviar: !!r.nao_enviar })
    }
    if (linhas.length < 1000) break
  }
  return out
}

/** Grava os telefones (o mesmo telefone atualiza; quem pediu para sair continua fora). */
export async function salvarContatos(admin: Admin, barbeariaId: string, contatos: ContatoLido[]): Promise<{ novos: number; atualizados: number }> {
  const antes = new Set((await lerContatos(admin, barbeariaId)).map((c) => c.telefone))
  const agora = new Date().toISOString()
  const linhas = contatos.map((c) => ({
    barbearia_id: barbeariaId,
    telefone: c.telefone,
    nome: c.nome,
    cliente_chave: c.chave,
    nascimento: c.nascimento,
    ultimo_agendamento: c.ultimo,
    atualizado_em: agora,
  }))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await admin.from('bm2_contatos').upsert(linhas.slice(i, i + 500), { onConflict: 'barbearia_id,telefone' })
    if (error) throw new Error(error.message)
  }
  const novos = contatos.filter((c) => !antes.has(c.telefone)).length
  return { novos, atualizados: contatos.length - novos }
}

/**
 * Apaga os telefones. Quem pediu para sair continua guardado (só o telefone
 * e a marca), para não voltar a receber se a lista subir de novo.
 */
export async function apagarContatos(admin: Admin, barbeariaId: string): Promise<void> {
  const { error } = await admin.from('bm2_contatos').delete().eq('barbearia_id', barbeariaId).eq('nao_enviar', false)
  if (error) throw new Error(error.message)
}

/** Clientes que receberam mensagem nos últimos 14 dias (não entram de novo). */
export async function enviadosRecentes(admin: Admin, barbeariaId: string): Promise<Set<string>> {
  const desde = new Date(Date.now() - DIAS_SEM_REPETIR * 86_400_000).toISOString()
  const { data } = await admin.from('bm2_disparo_envios')
    .select('cliente_chave')
    .eq('barbearia_id', barbeariaId).eq('situacao', 'enviado').gte('enviado_em', desde)
    .limit(5000)
  return new Set(((data ?? []) as { cliente_chave: string }[]).map((r) => r.cliente_chave))
}

export interface ItemNovo { chave: string; nome: string; telefone: string; texto: string }

export async function criarDisparo(admin: Admin, e: {
  barbeariaId: string
  usuarioId: string
  publico: Publico
  titulo: string
  modelo: string
  itens: ItemNovo[]
}): Promise<string> {
  const { data, error } = await admin.from('bm2_disparos')
    .insert({ barbearia_id: e.barbeariaId, publico: e.publico, titulo: e.titulo.slice(0, 80), modelo: e.modelo.slice(0, 2000), criado_por: e.usuarioId })
    .select('id').single()
  if (error || !data) throw new Error(error?.message ?? 'sem id')
  const id = (data as { id: string }).id
  const linhas = e.itens.map((it, i) => ({
    disparo_id: id,
    barbearia_id: e.barbeariaId,
    cliente_chave: it.chave,
    nome: it.nome.slice(0, 120),
    telefone: it.telefone,
    texto: it.texto.slice(0, 2000),
    ordem: i,
  }))
  for (let i = 0; i < linhas.length; i += 500) {
    const { error: err } = await admin.from('bm2_disparo_envios').upsert(linhas.slice(i, i + 500), { onConflict: 'disparo_id,cliente_chave', ignoreDuplicates: true })
    if (err) {
      await admin.from('bm2_disparos').delete().eq('id', id)
      throw new Error(err.message)
    }
  }
  return id
}

export type Situacao = 'pendente' | 'enviado' | 'pulado' | 'sair'

export interface Envio {
  id: string
  chave: string
  nome: string
  telefone: string | null
  texto: string
  situacao: Situacao
  enviadoEm: string | null
}

export interface Disparo {
  id: string
  publico: Publico
  titulo: string
  criadoEm: string
  envios: Envio[]
}

export async function lerDisparo(admin: Admin, barbeariaId: string, id: string): Promise<Disparo | null> {
  const { data: d } = await admin.from('bm2_disparos').select('id, publico, titulo, criado_em').eq('id', id).eq('barbearia_id', barbeariaId).maybeSingle()
  if (!d) return null
  const { data: es } = await admin.from('bm2_disparo_envios')
    .select('id, cliente_chave, nome, telefone, texto, situacao, enviado_em')
    .eq('disparo_id', id).order('ordem', { ascending: true }).limit(5000)
  const r = d as { id: string; publico: Publico; titulo: string; criado_em: string }
  return {
    id: r.id,
    publico: r.publico,
    titulo: r.titulo,
    criadoEm: r.criado_em,
    envios: ((es ?? []) as { id: string; cliente_chave: string; nome: string; telefone: string | null; texto: string; situacao: Situacao; enviado_em: string | null }[])
      .map((x) => ({ id: x.id, chave: x.cliente_chave, nome: x.nome, telefone: x.telefone, texto: x.texto, situacao: x.situacao, enviadoEm: x.enviado_em })),
  }
}

export interface ResumoDisparo {
  id: string
  publico: Publico
  titulo: string
  criadoEm: string
  total: number
  enviados: EnvioFeito[]
  pendentes: number
}

/** Últimos disparos com o que já foi mandado (para o resultado). */
export async function listarDisparos(admin: Admin, barbeariaId: string, n = 12): Promise<ResumoDisparo[]> {
  const { data: ds } = await admin.from('bm2_disparos').select('id, publico, titulo, criado_em')
    .eq('barbearia_id', barbeariaId).order('criado_em', { ascending: false }).limit(n)
  const lista = (ds ?? []) as { id: string; publico: Publico; titulo: string; criado_em: string }[]
  if (lista.length === 0) return []
  const { data: es } = await admin.from('bm2_disparo_envios')
    .select('disparo_id, cliente_chave, situacao, enviado_em')
    .in('disparo_id', lista.map((d) => d.id)).limit(20_000)
  const envios = (es ?? []) as { disparo_id: string; cliente_chave: string; situacao: Situacao; enviado_em: string | null }[]
  return lista.map((d) => {
    const meus = envios.filter((e) => e.disparo_id === d.id)
    return {
      id: d.id,
      publico: d.publico,
      titulo: d.titulo,
      criadoEm: d.criado_em,
      total: meus.length,
      enviados: meus.filter((e) => e.situacao === 'enviado' && e.enviado_em).map((e) => ({ chave: e.cliente_chave, enviadoEm: e.enviado_em! })),
      pendentes: meus.filter((e) => e.situacao === 'pendente').length,
    }
  })
}

/** Marca um envio. "sair" também tira o telefone das próximas listas. */
export async function marcarEnvio(admin: Admin, barbeariaId: string, envioId: string, situacao: Situacao): Promise<boolean> {
  const { data: e } = await admin.from('bm2_disparo_envios').select('id, telefone, cliente_chave').eq('id', envioId).eq('barbearia_id', barbeariaId).maybeSingle()
  if (!e) return false
  const patch: Record<string, unknown> = { situacao }
  if (situacao === 'enviado') patch.enviado_em = new Date().toISOString()
  if (situacao === 'pendente') patch.enviado_em = null
  const { error } = await admin.from('bm2_disparo_envios').update(patch).eq('id', envioId).eq('barbearia_id', barbeariaId)
  if (error) return false
  const tel = (e as { telefone: string | null }).telefone
  if (situacao === 'sair' && tel) {
    await admin.from('bm2_contatos').update({ nao_enviar: true, nao_enviar_em: new Date().toISOString() }).eq('barbearia_id', barbeariaId).eq('telefone', tel)
  }
  return true
}

export async function apagarDisparo(admin: Admin, barbeariaId: string, id: string): Promise<void> {
  await admin.from('bm2_disparos').delete().eq('id', id).eq('barbearia_id', barbeariaId)
}

// ─── Base das telas: histórico, telefones e quem recebeu há pouco ────────────

export interface BaseMensagens {
  visitas: Visita[]
  cob: Cobertura | null
  clientes: Cliente[]
  preco: number | null
  contatos: ContatoCliente[]
  recentes: Set<string>
}

export async function carregarBaseMensagens(admin: Admin, barbeariaId: string, hojeIso: string): Promise<BaseMensagens> {
  const desde = new Date(Date.parse(`${hojeIso}T12:00:00Z`) - 180 * 86_400_000).toISOString().slice(0, 10)
  const [visitas, preco, contatos, recentes] = await Promise.all([
    lerVisitas(admin, barbeariaId, desde).catch(() => [] as Visita[]),
    precoDoPlano(admin, barbeariaId).catch(() => null),
    lerContatos(admin, barbeariaId).catch(() => [] as ContatoCliente[]),
    enviadosRecentes(admin, barbeariaId).catch(() => new Set<string>()),
  ])
  const cob = coberturaDe(visitas)
  const clientes = cob ? montarClientes(visitas, cob.fim) : []
  return { visitas, cob, clientes, preco, contatos, recentes }
}
