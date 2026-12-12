/**
 * BARBERMETA 2.0 · o gerente no servidor: lê o que as regras precisam,
 * grava as mensagens em `bm2_mensagens` e manda o aviso no celular.
 *
 * Sempre com o cliente de serviço: quem chama já conferiu o acesso (o login
 * do dono, o link do barbeiro ou o segredo do agendador).
 */
import { configPush, type ConfigPush } from '@/lib/push/config'
import type { Inscricao } from '@/lib/push/enviar'
import { lerBarbeariaPorId, carregarPainelDaBarbearia, type PainelDono } from './dono'
import { aparelhosBm2, enviarUmaVez } from './avisosServidor'
import {
  mensagensDoDia, visibilidadeDe,
  type EntradaGerente, type MensagemGerente, type ItemCampanha, type Bloco, type AcaoMensagem,
} from './gerente'
import type { NomeFaixa } from './numeros'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any

export interface MensagemSalva {
  id: string
  barbeiro_id: string | null
  tipo: string
  marco: string
  titulo: string
  corpo: string
  blocos: Bloco[]
  acoes: AcaoMensagem[]
  dados: Record<string, unknown> | null
  criada_em: string
  lida_em: string | null
  resolvida_em: string | null
  resultado: string | null
}

const COLUNAS = 'id, barbeiro_id, tipo, marco, titulo, corpo, blocos, acoes, dados, criada_em, lida_em, resolvida_em, resultado'

/** Tudo o que as regras precisam além do painel. */
export async function montarEntrada(admin: Admin, p: PainelDono): Promise<EntradaGerente> {
  const id = p.barbearia.id
  const { mes, ano } = p.ciclo
  const [{ data: barb }, { data: meta }, { data: camp }] = await Promise.all([
    admin.from('barbearias').select('visibilidade_ranking').eq('id', id).maybeSingle(),
    admin.from('metas').select('id').eq('barbearia_id', id).eq('mes', mes).eq('ano', ano).maybeSingle(),
    admin.from('campanha').select('id, ativo').eq('barbearia_id', id).eq('mes', mes).eq('ano', ano).maybeSingle(),
  ])
  const premios = new Map<string, Partial<Record<NomeFaixa, string | null>>>()
  if (meta?.id) {
    const { data: ind } = await admin.from('metas_individuais')
      .select('barbeiro_id, bronze_premio, prata_premio, ouro_premio').eq('meta_id', meta.id)
    for (const r of (ind ?? []) as { barbeiro_id: string; bronze_premio: string | null; prata_premio: string | null; ouro_premio: string | null }[]) {
      premios.set(r.barbeiro_id, { bronze: limpar(r.bronze_premio), prata: limpar(r.prata_premio), ouro: limpar(r.ouro_premio) })
    }
  }
  let itensCampanha: ItemCampanha[] = []
  if (camp?.id && camp.ativo !== false) {
    const { data: serv } = await admin.from('campanha_servicos')
      .select('nome, pontos, conta_como_assinatura, eh_servico_feedback').eq('campanha_id', camp.id)
    itensCampanha = ((serv ?? []) as { nome: string; pontos: number; conta_como_assinatura: boolean | null; eh_servico_feedback: boolean | null }[])
      .filter((s) => !s.conta_como_assinatura && !s.eh_servico_feedback && Number(s.pontos) > 0 && s.nome?.trim())
      .sort((a, b) => Number(b.pontos) - Number(a.pontos))
      .slice(0, 6)
      .map((s) => ({ nome: s.nome.trim(), pontos: Number(s.pontos) }))
  }
  return {
    p,
    visibilidade: visibilidadeDe(barb?.visibilidade_ranking),
    premios,
    itensCampanha,
    diaSemana: new Date(`${p.calendario.hojeIso}T12:00:00`).getDay(),
  }
}

function limpar(s: string | null | undefined): string | null {
  const t = (s ?? '').trim()
  return t ? t.slice(0, 60) : null
}

/** Grava as mensagens; devolve só as que entraram agora (o marco repetido fica de fora). */
export async function gravarMensagens(admin: Admin, barbeariaId: string, msgs: MensagemGerente[]): Promise<MensagemSalva[]> {
  if (msgs.length === 0) return []
  const linhas = msgs.map((m) => ({
    barbearia_id: barbeariaId,
    barbeiro_id: m.para === 'dono' ? null : m.para,
    tipo: m.tipo,
    marco: m.marco,
    titulo: m.titulo.slice(0, 160),
    corpo: m.corpo.slice(0, 400),
    blocos: m.blocos,
    acoes: m.acoes,
    dados: m.dados ?? null,
  }))
  const { data, error } = await admin.from('bm2_mensagens')
    .upsert(linhas, { onConflict: 'barbearia_id,destino,marco', ignoreDuplicates: true })
    .select(COLUNAS)
  if (error) throw error
  return (data ?? []) as MensagemSalva[]
}

/**
 * Gera as mensagens de hoje de uma barbearia, grava e (com `push`) avisa no
 * celular. Rodar de novo no mesmo dia não duplica nada.
 */
export async function rodarGerente(admin: Admin, barbeariaId: string, opts: { push: boolean; painel?: PainelDono; cfg?: ConfigPush | null; aparelhos?: Map<string, Inscricao[]> } = { push: false }): Promise<{ novas: number; avisos: number }> {
  let p = opts.painel
  if (!p) {
    const b = await lerBarbeariaPorId(admin, barbeariaId)
    if (!b) return { novas: 0, avisos: 0 }
    p = await carregarPainelDaBarbearia(admin, b)
  }
  const entrada = await montarEntrada(admin, p)
  const novas = await gravarMensagens(admin, barbeariaId, mensagensDoDia(entrada))
  if (!opts.push || novas.length === 0) return { novas: novas.length, avisos: 0 }

  const cfg = opts.cfg ?? (await configPush(admin))
  if (!cfg) return { novas: novas.length, avisos: 0 }
  const aparelhos = opts.aparelhos ?? (await aparelhosBm2(admin, barbeariaId))
  const donos = Array.from(aparelhos.keys()).filter((k) => k.startsWith('dono:'))
  const codigoDe = new Map(p.equipe.map((b) => [b.id, b.codigo]))
  let avisos = 0
  for (const m of novas) {
    const destinos = m.barbeiro_id ? [`barbeiro:${m.barbeiro_id}`] : donos
    const url = m.barbeiro_id ? `/b2/${encodeURIComponent(codigoDe.get(m.barbeiro_id) ?? '')}/mensagens` : '/v2/gerente'
    for (const destino of destinos) {
      const lista = aparelhos.get(destino) ?? []
      if (lista.length === 0) continue
      const ok = await enviarUmaVez({
        admin, cfg, barbeariaId, destino, tipo: `bm2-g-${m.tipo}`, marco: `g:${m.marco}`, aparelhos: lista,
        mensagem: { titulo: m.titulo, corpo: m.corpo, url, tag: `bm2-g-${m.tipo}` },
      })
      if (ok) avisos++
    }
  }
  return { novas: novas.length, avisos }
}

/** As mensagens do dono (mais novas por último), dos últimos `dias`. */
export async function lerFeed(admin: Admin, barbeariaId: string, destino: 'dono' | string, dias = 30, limite = 80): Promise<MensagemSalva[]> {
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString()
  const { data } = await admin.from('bm2_mensagens').select(COLUNAS)
    .eq('barbearia_id', barbeariaId).eq('destino', destino).gte('criada_em', desde)
    .order('criada_em', { ascending: false }).limit(limite)
  return ((data ?? []) as MensagemSalva[]).reverse()
}

export async function naoLidas(admin: Admin, barbeariaId: string, destino: 'dono' | string): Promise<number> {
  const { count } = await admin.from('bm2_mensagens').select('id', { count: 'exact', head: true })
    .eq('barbearia_id', barbeariaId).eq('destino', destino).is('lida_em', null)
  return count ?? 0
}

export async function marcarLidas(admin: Admin, barbeariaId: string, destino: 'dono' | string): Promise<void> {
  await admin.from('bm2_mensagens').update({ lida_em: new Date().toISOString() })
    .eq('barbearia_id', barbeariaId).eq('destino', destino).is('lida_em', null)
}
