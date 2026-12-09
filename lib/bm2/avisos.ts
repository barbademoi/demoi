/**
 * BARBERMETA 2.0 · as frases e as regras dos avisos no celular do 2.0.
 *
 * Pura (sem banco): o servidor decide quem recebe e manda; aqui fica o texto e
 * o "quando". Mesmo jeito de escrever dos avisos do 1.0 (lib/push/mensagens):
 * o título carrega o fato, o corpo diz o que fazer, sem "Olá" e sem cobrança.
 *
 * Só vão para aparelhos que ativaram os avisos por uma tela do 2.0
 * (push_inscricoes.origem = 'bm2'). Quem está no 1.0 não recebe nada novo.
 */
import type { Mensagem } from '@/lib/push/mensagens'
import { NOMES_FAIXA, type NomeFaixa } from './numeros'
import { reais, primeiroNome, nomeDoMes } from './formato'

const MEDALHA: Record<NomeFaixa, string> = { bronze: '🥉', prata: '🥈', ouro: '🥇' }

/** O barbeiro subiu de faixa no lançamento do dono. */
export function avisoFaixaBarbeiro(o: {
  codigo: string
  faixa: NomeFaixa
  valor: number
  rotuloBase: string
  proxima: { nome: NomeFaixa; falta: number } | null
}): Mensagem {
  return {
    titulo: `${MEDALHA[o.faixa]} Você chegou no ${NOMES_FAIXA[o.faixa]}!`,
    corpo: o.proxima
      ? `${reais(o.valor)} de ${o.rotuloBase} no mês. Faltam ${reais(o.proxima.falta)} para o ${NOMES_FAIXA[o.proxima.nome]}.`
      : `${reais(o.valor)} de ${o.rotuloBase} no mês. Você bateu a maior faixa!`,
    url: `/b2/${encodeURIComponent(o.codigo)}`,
    tag: 'bm2-faixa',
  }
}

/** A casa subiu de faixa: todos os barbeiros ficam sabendo. */
export function avisoFaixaCasa(o: { codigo: string; faixa: NomeFaixa }): Mensagem {
  return {
    titulo: `${MEDALHA[o.faixa]} A barbearia chegou no ${NOMES_FAIXA[o.faixa]}!`,
    corpo: 'A meta da casa subiu de faixa com o lançamento de hoje. Veja como ficou.',
    url: `/b2/${encodeURIComponent(o.codigo)}`,
    tag: 'bm2-casa',
  }
}

/** De manhã, num dia de trabalho: quanto falta e quanto é por dia. */
export function avisoRitmoManha(o: {
  codigo: string
  faixa: NomeFaixa
  falta: number
  porDia: number
  diasRestantes: number
}): Mensagem {
  const corpo = o.diasRestantes > 1
    ? `São ${reais(o.porDia)} por dia nos ${o.diasRestantes} dias de trabalho que faltam. Bom trabalho hoje.`
    : 'Hoje é o último dia de trabalho do mês: dá para fechar.'
  return {
    titulo: `Faltam ${reais(o.falta)} para o ${NOMES_FAIXA[o.faixa]}`,
    corpo,
    url: `/b2/${encodeURIComponent(o.codigo)}`,
    tag: 'bm2-ritmo',
  }
}

export interface AtrasadoRitmo { id: string; nome: string; atras: number }

/** Para o dono, a partir do 10º dia do ciclo: quem está bem abaixo do ritmo. */
export function avisoAlertaRitmo(atrasados: AtrasadoRitmo[]): Mensagem {
  const nomes = atrasados.map((a) => primeiroNome(a.nome))
  const lista = nomes.length <= 2 ? nomes.join(' e ') : `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`
  const um = atrasados.length === 1
  return {
    titulo: um ? `${nomes[0]} está abaixo do ritmo da meta` : `${atrasados.length} barbeiros abaixo do ritmo da meta`,
    corpo: um
      ? `${reais(atrasados[0].atras)} atrás do ritmo do Bronze. Ainda dá tempo: vale uma conversa hoje.`
      : `${lista}. Ainda dá tempo de virar o mês: vale uma conversa hoje.`,
    url: '/v2/equipe?aba=ritmo',
    tag: 'bm2-alerta-ritmo',
  }
}

/** Primeiros dias do ciclo novo: a retrospectiva do mês que fechou. */
export function avisoRetrospectiva(o: { mes: number; url: string }): Mensagem {
  return {
    titulo: `Sua retrospectiva de ${nomeDoMes(o.mes)} está pronta`,
    corpo: 'O mês em números, pronto para olhar e postar nos stories.',
    url: o.url,
    tag: 'bm2-retro',
  }
}

/**
 * Quem está bem abaixo do ritmo: pelo menos 20% atrás do ritmo do Bronze, com
 * o ritmo já valendo alguma coisa (não no primeiro dia).
 */
export function atrasadosNoRitmo(equipe: { id: string; nome: string; valor: number; ritmo: { esperado: number; razao: number } }[]): AtrasadoRitmo[] {
  return equipe
    .filter((b) => b.ritmo.esperado > 0 && b.ritmo.razao < 0.8)
    .map((b) => ({ id: b.id, nome: b.nome, atras: Math.max(0, b.ritmo.esperado - b.valor) }))
    .sort((a, z) => z.atras - a.atras)
}

/** O alerta de ritmo sai uma vez por ciclo, entre o 10º e o 20º dia corrido. */
export function janelaAlertaRitmo(diaDoCiclo: number): boolean {
  return diaDoCiclo >= 10 && diaDoCiclo <= 20
}
