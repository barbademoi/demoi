'use server'

import { revalidatePath } from 'next/cache'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { estaFechado } from '@/lib/mesFechado'
import { resetarRegrasGerais, salvarCampanha, salvarModoMes, salvarRegrasGerais } from '@/app/dashboard/campanha/actions'
import type { ModoPontos } from '@/types/database'

export interface ServicoV2 {
  id?: string
  emoji: string
  nome: string
  pontos: number
  /** o item fixo "Assinatura vendida" (conta para o bônus) */
  assinatura: boolean
  /** criado pelo Feedback Premiado: o nome e os pontos vêm de lá */
  feedback?: boolean
}

export interface DadosCampanhaV2 {
  mes: number
  ano: number
  ativo: boolean
  modo: ModoPontos
  minPontos: number
  minPontosRecep: number
  bonusQtd: number
  bonusValor: number
  quemLanca: 'barbeiro' | 'dono'
  observacoes: string
  servicos: ServicoV2[]
  /** valor em R$ de cada posição, do 1º em diante */
  premios: number[]
  /** null = voltar às regras padrão do BarberMeta */
  regrasGerais: string[] | null
  regrasMudaram: boolean
}

const inteiro = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)))
const dinheiro = (v: unknown) => Math.min(1_000_000, Math.max(0, Math.round((Number(v) || 0) * 100) / 100))

/**
 * Salva a campanha de pontos do mês pelo 2.0. Grava nas mesmas tabelas e com
 * as mesmas regras do painel de sempre (campanha, campanha_servicos,
 * campanha_premios, modo_mes e regras gerais da barbearia).
 */
export async function salvarCampanhaV2(d: DadosCampanhaV2): Promise<{ ok: true } | { erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { erro: quem.erro }
  const db = quem.db
  const barbeariaId = quem.barbearia.id

  const mes = Math.trunc(Number(d.mes))
  const ano = Math.trunc(Number(d.ano))
  if (!(mes >= 1 && mes <= 12) || !(ano >= 2024 && ano <= 2100)) return { erro: 'Mês inválido.' }
  if ((await estaFechado(db, barbeariaId, mes, ano)).fechado) return { erro: 'Este mês está fechado. Reabra o mês antes de mudar a campanha.' }

  // Itens: nomes preenchidos, um só "Assinatura vendida", ids só desta campanha.
  const { data: camp } = await db.from('campanha').select('id, ativo').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano).maybeSingle()
  const { data: existentes } = camp
    ? await db.from('campanha_servicos').select('id').eq('campanha_id', camp.id)
    : { data: [] }
  const idsDaCampanha = new Set(((existentes ?? []) as { id: string }[]).map((s) => s.id))

  let temAssinatura = false
  const servicos: { id?: string; emoji: string; nome: string; pontos: number; contaComoAssinatura: boolean }[] = []
  const nomes = new Set<string>()
  for (const s of d.servicos ?? []) {
    const nome = String(s.nome ?? '').trim().slice(0, 60)
    if (!nome) return { erro: 'Dê um nome para cada item que vale ponto (ou remova o que estiver em branco).' }
    const chave = nome.toLocaleLowerCase('pt-BR')
    if (nomes.has(chave)) return { erro: `"${nome}" aparece duas vezes. Deixe um só.` }
    nomes.add(chave)
    const assinatura = Boolean(s.assinatura) && !temAssinatura
    if (assinatura) temAssinatura = true
    servicos.push({
      id: s.id && idsDaCampanha.has(s.id) ? s.id : undefined,
      emoji: String(s.emoji ?? '').trim().slice(0, 8) || '✂️',
      nome,
      pontos: inteiro(s.pontos, 10_000),
      contaComoAssinatura: assinatura,
    })
  }
  if (!temAssinatura) return { erro: 'Falta o item "Assinatura vendida".' }

  const premios = (d.premios ?? []).slice(0, 20).map((v, i) => ({ posicao: i + 1, valor: dinheiro(v) }))

  const res = await salvarCampanha({
    mes,
    ano,
    minPontos: inteiro(d.minPontos, 100_000),
    minPontosRecep: inteiro(d.minPontosRecep, 100_000),
    bonusAssinQtd: inteiro(d.bonusQtd, 1_000),
    bonusAssinValor: dinheiro(d.bonusValor),
    regrasPersonalizadas: String(d.observacoes ?? '').slice(0, 2000),
    quemLanca: d.quemLanca === 'dono' ? 'dono' : 'barbeiro',
    servicos,
    premios,
  })
  if (res && 'error' in res && res.error) return { erro: res.error }

  // Ligada ou pausada (o painel de sempre tem uma chave separada para isso).
  const ativo = d.ativo !== false
  const { data: salva } = await db.from('campanha').select('id, ativo').eq('barbearia_id', barbeariaId).eq('mes', mes).eq('ano', ano).maybeSingle()
  if (salva && (salva.ativo ?? true) !== ativo) {
    const { error } = await db.from('campanha').update({ ativo }).eq('id', salva.id)
    if (error) return { erro: 'A campanha foi salva, mas não deu para ligar ou pausar. Tente de novo.' }
  }

  const modo: ModoPontos = d.modo === 'metas' || d.modo === 'pontos' ? d.modo : 'ambos'
  const rm = await salvarModoMes(modo, mes, ano)
  if (rm && 'error' in rm && rm.error) return { erro: rm.error }

  if (d.regrasMudaram) {
    const rr = d.regrasGerais === null
      ? await resetarRegrasGerais()
      : await salvarRegrasGerais((d.regrasGerais ?? []).slice(0, 30).map((r) => String(r)))
    if (rr && 'error' in rr && rr.error) return { erro: rr.error }
  }

  revalidatePath('/v2', 'layout')
  revalidatePath('/b2/[codigo]', 'layout')
  return { ok: true }
}
