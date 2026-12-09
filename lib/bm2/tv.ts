/**
 * BarberMeta 2.0 · Modo TV. A tela que fica ligada na barbearia.
 *
 * O link é /tv/<token>: quem tem o link vê. Por isso a TV, por padrão, mostra
 * só porcentagem e faixa; valores em R$ só aparecem se o dono ligar.
 * O pacote é montado aqui, no servidor, já sem o que não pode aparecer.
 */
import { randomBytes } from 'node:crypto'
import type { PainelDono } from './dono'
import { NOMES_FAIXA, type NomeFaixa, type SituacaoFaixa } from './numeros'

export function novoTokenTv(): string {
  return randomBytes(18).toString('base64url')
}

export function tokenTvValido(t: string): boolean {
  return /^[A-Za-z0-9_-]{20,40}$/.test(t)
}

export interface LinhaTv {
  id: string
  nome: string
  foto: string | null
  pct: number
  faixa: NomeFaixa | null
  proxima: string | null
  sequencia: number
  subiuHoje: boolean
  /** % da próxima faixa (100 se bateu tudo). */
  pctProxima: number
  /** Onde fica cada faixa na barra (em % da faixa mais alta). */
  marcas: MarcaTv[]
  /** No ritmo da 1ª faixa até hoje? null = sem meta. */
  noRitmo: boolean | null
  /** Só quando o dono liberou valores. */
  valor: number | null
  falta: number | null
}

export interface MarcaTv { nome: NomeFaixa; pct: number }

export interface DadosTv {
  barbearia: { nome: string; logoUrl: string | null }
  periodo: string
  mostrarValores: boolean
  casa: {
    pct: number
    faixa: NomeFaixa | null
    proxima: string | null
    pctProxima: number
    marcas: MarcaTv[]
    /** O mês até hoje e o ritmo da próxima faixa, em % da faixa mais alta (sem R$). */
    curva: number[]
    reta: number[]
    valor: number | null
    falta: number | null
    porDia: number | null
  }
  diasRestantes: number
  dias: { total: number; feitos: number }
  resumo: { total: number; comMeta: number; noRitmo: number; comFaixa: number; noOuro: number; lancaramHoje: number }
  destaques: {
    maiorSequencia: { nome: string; dias: number } | null
    maisPerto: { nome: string; faixa: string; pct: number } | null
    subiramHoje: string[]
  }
  equipe: LinhaTv[]
  pontos: { nome: string; pontos: number }[] | null
  /** Assinatura para a TV saber que algo mudou (e comemorar). */
  versao: string
}

function marcasDe(sit: SituacaoFaixa): MarcaTv[] {
  if (!sit.topo) return []
  const topo = sit.topo.alvo
  return sit.lista.map((x) => ({ nome: x.nome, pct: Math.round((x.alvo / topo) * 1000) / 10 }))
}

function emPctDoTopo(serie: number[], topo: number | null | undefined): number[] {
  if (!topo || !(topo > 0)) return []
  return serie.map((v) => Math.round((Math.max(0, v) / topo) * 1000) / 10)
}

export function montarDadosTv(p: PainelDono, mostrarValores: boolean): DadosTv {
  const linhas: LinhaTv[] = p.equipe.map((b) => ({
    id: b.id,
    nome: b.nome,
    foto: b.foto,
    pct: Math.round(b.situacao.pctTopo),
    faixa: b.situacao.atingida,
    proxima: b.situacao.proxima ? NOMES_FAIXA[b.situacao.proxima.nome] : null,
    sequencia: b.sequencia,
    subiuHoje: b.hoje > 0,
    pctProxima: Math.round(b.situacao.pctProxima),
    marcas: marcasDe(b.situacao),
    noRitmo: b.situacao.temMeta ? b.ritmo.razao >= 1 : null,
    valor: mostrarValores ? Math.round(b.valor) : null,
    falta: mostrarValores && b.situacao.proxima ? Math.round(b.situacao.falta) : null,
  }))
  linhas.sort((a, z) => z.pct - a.pct || (z.valor ?? 0) - (a.valor ?? 0) || a.nome.localeCompare(z.nome))
  const c = p.casa.situacao
  const comMeta = linhas.filter((l) => l.noRitmo !== null)
  const comSequencia = [...linhas].filter((l) => l.sequencia >= 2).sort((a, z) => z.sequencia - a.sequencia)
  const pertos = linhas.filter((l) => l.proxima && l.pctProxima >= 50 && l.pctProxima < 100).sort((a, z) => z.pctProxima - a.pctProxima)
  const versao = [p.casa.valor, ...p.equipe.map((b) => `${b.id}:${b.valor}`)].join('|')
  return {
    barbearia: { nome: p.barbearia.nome, logoUrl: p.barbearia.logoUrl },
    periodo: p.ciclo.label,
    mostrarValores,
    casa: {
      pct: Math.round(c.pctTopo),
      faixa: c.atingida,
      proxima: c.proxima ? NOMES_FAIXA[c.proxima.nome] : null,
      pctProxima: Math.round(c.pctProxima),
      marcas: marcasDe(c),
      curva: emPctDoTopo(p.casa.curva, c.topo?.alvo),
      reta: emPctDoTopo(p.casa.reta, c.topo?.alvo),
      valor: mostrarValores ? Math.round(p.casa.valor) : null,
      falta: mostrarValores && c.proxima ? Math.round(c.falta) : null,
      porDia: mostrarValores && c.proxima ? Math.round(p.casa.porDia) : null,
    },
    diasRestantes: p.calendario.trabalho.restantes,
    dias: { total: p.calendario.trabalho.total, feitos: p.calendario.trabalho.feitos },
    resumo: {
      total: linhas.length,
      comMeta: comMeta.length,
      noRitmo: comMeta.filter((l) => l.noRitmo).length,
      comFaixa: linhas.filter((l) => l.faixa).length,
      noOuro: linhas.filter((l) => l.faixa === 'ouro').length,
      lancaramHoje: linhas.filter((l) => l.subiuHoje).length,
    },
    destaques: {
      maiorSequencia: comSequencia[0] ? { nome: comSequencia[0].nome, dias: comSequencia[0].sequencia } : null,
      maisPerto: pertos[0] && pertos[0].proxima ? { nome: pertos[0].nome, faixa: pertos[0].proxima, pct: pertos[0].pctProxima } : null,
      subiramHoje: linhas.filter((l) => l.subiuHoje).map((l) => l.nome),
    },
    equipe: linhas,
    pontos: p.campanha?.ativa ? p.campanha.ranking.slice(0, 5).map((x) => ({ nome: x.nome, pontos: x.pontos })) : null,
    versao: hashCurto(versao),
  }
}

function hashCurto(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}
