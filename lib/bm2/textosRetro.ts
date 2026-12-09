/**
 * Textos da Retrospectiva que aparecem na imagem dos stories. Puros.
 * Ficam aqui para a tela e a imagem dizerem a mesma coisa.
 */
import { NOMES_FAIXA, type NomeFaixa } from './numeros'
import { reais, primeiroNome } from './formato'
import { nomeMes, type RetroMes, type RetroAno, type LinhaRetro } from './retrospectiva'
import type { CartaoRetro } from './imagemRetro'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function textoVariacao(v: number | null): { texto: string; sobe: boolean } | null {
  if (v == null || !Number.isFinite(v)) return null
  const r = Math.round(v * 100)
  if (r === 0) return { texto: 'igual ao mês anterior', sobe: true }
  return { texto: `${r > 0 ? '+' : '−'}${Math.abs(r)}% vs o mês anterior`, sobe: r > 0 }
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
    variacao: null,
    linhas,
    selo: null,
  }
}

export function cartaoMesBarbeiro(r: RetroMes, l: LinhaRetro, barbearia: string, mostrarPosicao: boolean): CartaoRetro {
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
    selo: l.faixa ? NOMES_FAIXA[l.faixa as NomeFaixa] : null,
  }
}
