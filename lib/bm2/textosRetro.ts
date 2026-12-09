/**
 * Textos da Retrospectiva que aparecem na imagem dos stories. Puros.
 * Ficam aqui para a tela e a imagem dizerem a mesma coisa.
 */
import { NOMES_FAIXA, type NomeFaixa } from './numeros'
import { reais, reaisCurto, primeiroNome } from './formato'
import { nomeMes, type RetroMes, type RetroAno, type LinhaRetro } from './retrospectiva'
import type { CartaoRetro } from './imagemRetro'
import type { Medalha } from './conquistas'

const MESES3 = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const m3 = (m: number) => MESES3[(m - 1 + 12) % 12]
const curto = (v: number) => (v > 0 ? reaisCurto(v).replace('R$ ', '') : '')

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function textoVariacao(v: number | null, contra = 'o mês anterior'): { texto: string; sobe: boolean } | null {
  if (v == null || !Number.isFinite(v)) return null
  const r = Math.round(v * 100)
  if (r === 0) return { texto: `igual ${contra.startsWith('o ') ? 'ao' + contra.slice(1) : 'a ' + contra}`, sobe: true }
  return { texto: `${r > 0 ? '+' : '−'}${Math.abs(r)}% vs ${contra}`, sobe: r > 0 }
}

export function diaCurto(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} de ${nomeMes(m)}`
}

export function cartaoMesDono(r: RetroMes, barbearia: string): CartaoRetro {
  const linhas: CartaoRetro['linhas'] = []
  if (r.campeao) linhas.push({ rotulo: 'Campeão do mês', valor: primeiroNome(r.campeao.nome) })
  if (r.maisEvoluiu) linhas.push({ rotulo: 'Quem mais cresceu', valor: `${primeiroNome(r.maisEvoluiu.nome)} +${Math.round((r.maisEvoluiu.variacao ?? 0) * 100)}%` })
  const nFaixa = r.faixas.ouro.length + r.faixas.prata.length + r.faixas.bronze.length
  if (nFaixa > 0) linhas.push({ rotulo: 'Bateram meta', valor: `${nFaixa} ${nFaixa === 1 ? 'barbeiro' : 'barbeiros'}` })
  if (r.casa.atendimentos > 0) linhas.push({ rotulo: 'Atendimentos', valor: String(r.casa.atendimentos) })
  if (r.melhorDia) linhas.push({ rotulo: 'Melhor dia', valor: diaCurto(r.melhorDia.iso) })
  return {
    barbearia,
    titulo: `Retrospectiva de ${nomeMes(r.mes)}`,
    subtitulo: r.casa.faixa ? `A casa bateu o ${NOMES_FAIXA[r.casa.faixa]}!` : 'O mês da equipe',
    legenda: r.casa.fonte === 'faturamento' ? 'Faturamento da casa' : `Total da equipe (${r.rotuloBase})`,
    grande: reais(r.casa.valor),
    variacao: textoVariacao(r.casa.variacao),
    linhas,
    selo: r.casa.faixa ? `${NOMES_FAIXA[r.casa.faixa]} da casa` : null,
    grade: [
      ...(r.casa.atendimentos > 0 ? [{ rotulo: 'Atendimentos', valor: String(r.casa.atendimentos) }] : []),
      ...(r.casa.ticket ? [{ rotulo: 'Ticket médio', valor: reais(r.casa.ticket) }] : []),
      ...(r.metas.comMeta > 0 ? [{ rotulo: 'Bateram meta', valor: `${r.metas.bateram} de ${r.metas.comMeta}` }] : []),
      ...(r.melhorDia ? [{ rotulo: 'Melhor dia', valor: diaCurto(r.melhorDia.iso) }] : []),
      ...(r.mediaPorDia != null ? [{ rotulo: 'Média por dia', valor: reais(r.mediaPorDia) }] : []),
    ].slice(0, 4),
    barras: r.seisMeses.filter((m) => m.valor > 0).length >= 2
      ? { titulo: 'Últimos meses', itens: r.seisMeses.map((m) => ({ rotulo: m3(m.mes), valor: m.valor, destaque: m.atual, texto: curto(m.valor) })) }
      : r.dias.some((d) => d.valor > 0)
        ? { titulo: 'Dia a dia', itens: r.dias.map((d) => ({ rotulo: String(Number(d.iso.slice(8))), valor: d.valor, destaque: r.melhorDia?.iso === d.iso })) }
        : null,
    podio: r.ranking.length >= 2
      ? { titulo: 'Pódio do mês', itens: r.ranking.slice(0, 3).map((x) => ({ nome: primeiroNome(x.nome), valor: reaisCurto(x.valor) })) }
      : null,
  }
}

export function cartaoAnoDono(r: RetroAno, barbearia: string): CartaoRetro {
  const linhas: CartaoRetro['linhas'] = []
  if (r.melhorMes) linhas.push({ rotulo: 'Melhor mês', valor: `${cap(nomeMes(r.melhorMes.mes))} · ${reais(r.melhorMes.valor)}` })
  if (r.campeao) linhas.push({ rotulo: 'Campeão do ano', valor: primeiroNome(r.campeao.nome) })
  if (r.maisFaixas) linhas.push({ rotulo: 'Mais metas batidas', valor: `${primeiroNome(r.maisFaixas.nome)} · ${r.maisFaixas.faixas}x` })
  linhas.push({ rotulo: 'Meses com lançamento', valor: String(r.meses.length) })
  return {
    barbearia,
    titulo: `Retrospectiva ${r.ano}`,
    subtitulo: 'O ano da equipe',
    legenda: r.fonte === 'faturamento' ? 'Faturamento da casa no ano' : `Total da equipe no ano (${r.rotuloBase})`,
    grande: reais(r.total),
    variacao: r.anterior?.variacao != null ? textoVariacao(r.anterior.variacao, 'o ano anterior') : null,
    linhas,
    selo: null,
    grade: [
      { rotulo: 'Meses com lançamento', valor: String(r.meses.length) },
      ...(r.mediaMes != null ? [{ rotulo: 'Média por mês', valor: reais(r.mediaMes) }] : []),
      { rotulo: 'Metas batidas', valor: String(r.metasNoAno) },
      ...(r.melhorMes ? [{ rotulo: 'Melhor mês', valor: cap(nomeMes(r.melhorMes.mes)) }] : []),
    ].slice(0, 4),
    barras: r.meses.length > 0
      ? { titulo: 'Mês a mês', itens: Array.from({ length: 12 }, (_, i) => { const v = r.meses.find((x) => x.mes === i + 1)?.valor ?? 0; return { rotulo: m3(i + 1).slice(0, 1).toUpperCase(), valor: v, destaque: r.melhorMes?.mes === i + 1 } }) }
      : null,
    podio: r.ranking.length >= 2
      ? { titulo: 'Pódio do ano', itens: r.ranking.slice(0, 3).map((x) => ({ nome: primeiroNome(x.nome), valor: reaisCurto(x.total) })) }
      : null,
  }
}

export function cartaoMesBarbeiro(r: RetroMes, l: LinhaRetro, barbearia: string, mostrarPosicao: boolean, extras?: { nivel?: string | null; medalhas?: Medalha[] }): CartaoRetro {
  const linhas: CartaoRetro['linhas'] = []
  if (mostrarPosicao) linhas.push({ rotulo: 'Posição na equipe', valor: `${l.posicao}º de ${r.ranking.length}` })
  if (l.atendimentos > 0) linhas.push({ rotulo: 'Atendimentos', valor: String(l.atendimentos) })
  if (l.ticket) linhas.push({ rotulo: 'Ticket médio', valor: reais(l.ticket) })
  const md = r.melhorDiaPor[l.id]
  if (md) linhas.push({ rotulo: 'Melhor dia', valor: `${diaCurto(md.iso)} · ${reais(md.valor)}` })
  return {
    barbearia,
    titulo: `Meu ${nomeMes(r.mes)}`,
    subtitulo: l.faixa ? `Bati o ${NOMES_FAIXA[l.faixa as NomeFaixa]}!` : primeiroNome(l.nome),
    legenda: r.rotuloBase === 'faturamento' ? 'Meu faturamento' : 'Minha comissão',
    grande: reais(l.valor),
    variacao: textoVariacao(l.variacao),
    linhas,
    selo: l.faixa ? NOMES_FAIXA[l.faixa as NomeFaixa] : l.recorde ? 'Recorde pessoal' : null,
    grade: [
      ...(mostrarPosicao ? [{ rotulo: 'Posição na equipe', valor: `${l.posicao}º de ${r.ranking.length}` }] : []),
      ...(l.atendimentos > 0 ? [{ rotulo: 'Atendimentos', valor: String(l.atendimentos) }] : []),
      ...(l.ticket ? [{ rotulo: 'Ticket médio', valor: reais(l.ticket) }] : []),
      ...(md ? [{ rotulo: 'Melhor dia', valor: diaCurto(md.iso) }] : []),
      ...(extras?.nivel ? [{ rotulo: 'Nível', valor: extras.nivel }] : []),
      ...(l.pctMeta != null ? [{ rotulo: 'Da faixa mais alta', valor: `${Math.round(l.pctMeta)}%` }] : []),
    ].slice(0, 4),
    barras: (() => {
      const h = r.historicoPor[l.id] ?? []
      if (h.filter((m) => m.valor > 0).length < 2) return null
      return { titulo: 'Meus últimos meses', itens: h.map((m, i) => ({ rotulo: m3(m.mes), valor: m.valor, destaque: i === h.length - 1, texto: curto(m.valor) })) }
    })(),
    chips: extras?.medalhas?.some((m) => m.ganhou)
      ? { titulo: 'Medalhas', itens: extras.medalhas.filter((m) => m.ganhou).map((m) => m.titulo) }
      : null,
  }
}
