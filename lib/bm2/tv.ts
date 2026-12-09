/**
 * BarberMeta 2.0 · Modo TV. A tela que fica ligada na barbearia.
 *
 * O link é /tv/<token>: quem tem o link vê. Por isso a TV, por padrão, mostra
 * só porcentagem e faixa; valores em R$ só aparecem se o dono ligar.
 * O pacote é montado aqui, no servidor, já sem o que não pode aparecer.
 */
import { randomBytes } from 'node:crypto'
import type { PainelDono } from './dono'
import { NOMES_FAIXA, type NomeFaixa } from './numeros'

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
  /** Só quando o dono liberou valores. */
  valor: number | null
  falta: number | null
}

export interface DadosTv {
  barbearia: { nome: string; logoUrl: string | null }
  periodo: string
  mostrarValores: boolean
  casa: { pct: number; faixa: NomeFaixa | null; proxima: string | null; valor: number | null; falta: number | null; porDia: number | null }
  diasRestantes: number
  equipe: LinhaTv[]
  pontos: { nome: string; pontos: number }[] | null
  /** Assinatura para a TV saber que algo mudou (e comemorar). */
  versao: string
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
    valor: mostrarValores ? Math.round(b.valor) : null,
    falta: mostrarValores && b.situacao.proxima ? Math.round(b.situacao.falta) : null,
  }))
  linhas.sort((a, z) => z.pct - a.pct || (z.valor ?? 0) - (a.valor ?? 0) || a.nome.localeCompare(z.nome))
  const c = p.casa.situacao
  const versao = [p.casa.valor, ...p.equipe.map((b) => `${b.id}:${b.valor}`)].join('|')
  return {
    barbearia: { nome: p.barbearia.nome, logoUrl: p.barbearia.logoUrl },
    periodo: p.ciclo.label,
    mostrarValores,
    casa: {
      pct: Math.round(c.pctTopo),
      faixa: c.atingida,
      proxima: c.proxima ? NOMES_FAIXA[c.proxima.nome] : null,
      valor: mostrarValores ? Math.round(p.casa.valor) : null,
      falta: mostrarValores && c.proxima ? Math.round(c.falta) : null,
      porDia: mostrarValores && c.proxima ? Math.round(p.casa.porDia) : null,
    },
    diasRestantes: p.calendario.trabalho.restantes,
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
