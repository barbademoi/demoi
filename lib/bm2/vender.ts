/**
 * BARBERMETA 2.0 · gerente, parte de vender (regras puras, sem banco).
 *
 *   - Prova de resultado em 90 dias: entre 90 e 150 dias depois de ligar o
 *     BarberMeta, compara a média da casa nos 3 meses antes com a dos meses
 *     fechados depois. Só fala quando cresceu (3% ou mais) e convida para o
 *     depoimento.
 *   - Ponte para a mentoria: 3 meses fechados seguidos abaixo do bronze da
 *     casa. Mostra os números, aponta se a meta está alta demais e oferece a
 *     mentoria (página de compra ou WhatsApp).
 *
 * Nada de comissão: só o valor da casa e a meta que o dono definiu.
 */
import type { MensagemGerente, AcaoMensagem, Bloco } from './gerente'
import { reais, pct } from './formato'

// ─────────────────────────────────────────────────────────────────────────────
// Prova de 90 dias
// ─────────────────────────────────────────────────────────────────────────────

/** Mínimo de crescimento para a mensagem sair (abaixo disso é ruído). */
export const CRESCIMENTO_MINIMO = 3

export interface EntradaProva {
  barbearia: string
  /** Data em que o BarberMeta foi ligado (AAAA-MM-DD). */
  ativadoEm: string
  hojeIso: string
  /** Valor da casa nos meses antes de ligar (do mais antigo ao mais novo). */
  antes: { nome: string; valor: number }[]
  /** Valor da casa nos meses fechados depois de ligar. */
  depois: { nome: string; valor: number }[]
  /** Algum dono já mandou depoimento? */
  jaTemDepoimento: boolean
  /** A campanha do depoimento premiado está aberta? */
  campanhaAberta: boolean
}

export function diasEntre(deIso: string, ateIso: string): number {
  const a = Date.UTC(+deIso.slice(0, 4), +deIso.slice(5, 7) - 1, +deIso.slice(8, 10))
  const b = Date.UTC(+ateIso.slice(0, 4), +ateIso.slice(5, 7) - 1, +ateIso.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

/** A janela em que a prova pode sair: de 90 a 150 dias depois de ligar. */
export function naJanelaDaProva(ativadoEm: string, hojeIso: string): boolean {
  const d = diasEntre(ativadoEm, hojeIso)
  return d >= 90 && d <= 150
}

const media = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0)

export function provaDe90Dias(e: EntradaProva): MensagemGerente | null {
  if (!naJanelaDaProva(e.ativadoEm, e.hojeIso)) return null
  const antes = e.antes.filter((m) => m.valor > 0)
  const depois = e.depois.filter((m) => m.valor > 0)
  if (antes.length < 2 || depois.length < 2) return null
  const mA = media(antes.map((m) => m.valor))
  const mD = media(depois.map((m) => m.valor))
  if (mA <= 0) return null
  const cresc = ((mD - mA) / mA) * 100
  if (cresc < CRESCIMENTO_MINIMO) return null

  const ganhoMes = Math.round((mD - mA) / 10) * 10
  const melhor = depois.reduce((a, b) => (b.valor > a.valor ? b : a))
  const blocos: Bloco[] = [
    {
      t: 'numeros',
      itens: [
        { rotulo: `Antes (média de ${antes.length} meses)`, valor: reais(mA) },
        { rotulo: `Com o BarberMeta (média de ${depois.length} meses)`, valor: reais(mD), tom: 'bom' },
        { rotulo: 'A mais por mês', valor: `${reais(ganhoMes)} (+${pct(cresc)})`, tom: 'bom' },
      ],
    },
    {
      t: 'lista',
      titulo: 'Mês a mês',
      itens: [
        ...antes.map((m) => `${m.nome}: ${reais(m.valor)} (antes)`),
        ...depois.map((m) => `${m.nome}: ${reais(m.valor)}${m === melhor ? ' ⭐ o melhor' : ''}`),
      ],
    },
  ]

  const acoes: AcaoMensagem[] = []
  if (e.jaTemDepoimento) {
    blocos.push({ t: 'texto', v: 'Obrigado pelo depoimento que você já mandou. Se quiser, atualize com estes números.' })
    acoes.push({ rotulo: 'Ver o meu depoimento', href: '/dashboard/depoimento' })
  } else {
    blocos.push({
      t: 'texto',
      v: e.campanhaAberta
        ? 'Conta como foi num depoimento: se ele for escolhido, vale 1 ano de BarberMeta. Abaixo tem um rascunho com os seus números para começar.'
        : 'Conta como foi num depoimento: ajuda outros donos a decidir. Abaixo tem um rascunho com os seus números para começar.',
    })
    blocos.push({
      t: 'copiar',
      titulo: 'Rascunho do depoimento',
      v: `Comecei a usar o BarberMeta na ${e.barbearia} e em 3 meses o faturamento passou de ${reais(mA)} para ${reais(mD)} por mês (+${pct(cresc)}). `
        + 'A equipe passou a ver a meta e o ranking todo dia no celular e a correr atrás do bronze, da prata e do ouro. '
        + 'O que mais mudou para mim foi: ',
    })
    acoes.push({ rotulo: 'Escrever o depoimento', href: '/dashboard/depoimento', principal: true })
  }

  return {
    para: 'dono',
    tipo: 'prova-dono',
    marco: 'prova:90',
    titulo: `90 dias de BarberMeta: +${pct(cresc)} por mês`,
    corpo: `A casa passou de ${reais(mA)} para ${reais(mD)} por mês em média: ${reais(ganhoMes)} a mais.`,
    blocos,
    acoes,
    dados: { antes: mA, depois: mD, crescimento: cresc },
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Ponte para a mentoria
// ─────────────────────────────────────────────────────────────────────────────

/** Meses fechados seguidos abaixo do bronze para a oferta aparecer. */
export const MESES_ABAIXO = 3
/** Intervalo mínimo entre duas ofertas. */
export const DIAS_ENTRE_OFERTAS = 90

export interface MesMeta {
  nome: string
  mes: number
  ano: number
  valor: number
  /** O bronze da casa (ou a meta única), 0 quando não tinha meta. */
  meta: number
}

export interface EntradaMentoria {
  /** Os últimos meses fechados, do mais antigo ao mais novo. */
  meses: MesMeta[]
  /** Página de compra da mentoria (/comprar/p/...) quando existe. */
  produto: { nome: string; href: string } | null
  /** Link do WhatsApp (sem o texto) para quando não há página. */
  whatsapp: string
}

export function linkZap(base: string, texto: string): string {
  return `${base}${base.includes('?') ? '&' : '?'}text=${encodeURIComponent(texto)}`
}

export function ponteMentoria(e: EntradaMentoria): MensagemGerente | null {
  const ult = e.meses.slice(-MESES_ABAIXO)
  if (ult.length < MESES_ABAIXO) return null
  if (!ult.every((m) => m.meta > 0 && m.valor > 0 && m.valor < m.meta)) return null

  const fim = ult[ult.length - 1]
  const mediaValor = media(ult.map((m) => m.valor))
  const mediaPct = media(ult.map((m) => (m.valor / m.meta) * 100))
  const acimaDoFeito = ((fim.meta - mediaValor) / mediaValor) * 100

  const dicas: string[] = []
  if (acimaDoFeito > 15) {
    dicas.push(`A meta bronze está ${pct(acimaDoFeito)} acima do que a casa fez em média. Meta que ninguém alcança desanima: talvez valha ajustar o bronze para perto de ${reais(Math.round((mediaValor * 1.05) / 100) * 100)} e deixar a prata e o ouro para puxar.`)
  }
  const subindo = ult[2].valor > ult[0].valor * 1.03
  dicas.push(subindo
    ? 'A casa está subindo, só que não no ritmo da meta: o caminho existe, falta acelerar.'
    : 'A casa não subiu nesses 3 meses: vale olhar preço, agenda vazia e venda de produto antes de cobrar mais da equipe.')

  const nomeOferta = e.produto?.nome || 'a mentoria'
  const naOferta = e.produto ? `Na ${e.produto.nome}` : 'Na mentoria'
  const blocos: Bloco[] = [
    { t: 'numeros', itens: ult.map((m) => ({ rotulo: m.nome, valor: `${pct((m.valor / m.meta) * 100)} do bronze`, tom: 'ruim' as const })) },
    { t: 'lista', titulo: 'O que os números dizem', itens: dicas },
    {
      t: 'texto',
      v: `Três meses seguidos abaixo da meta costumam ter uma causa que não aparece no dia a dia. ${naOferta}, os seus números são olhados junto com você e sai o plano dos próximos 90 dias.`,
    },
  ]

  const acoes: AcaoMensagem[] = e.produto
    ? [{ rotulo: `Conhecer ${nomeOferta}`, href: e.produto.href, principal: true }]
    : [{
        rotulo: 'Conversar sobre a mentoria',
        href: linkZap(e.whatsapp, `Oi! O BarberMeta mostrou que a minha barbearia ficou 3 meses abaixo da meta (média de ${pct(mediaPct)} do bronze). Quero saber da mentoria.`),
        principal: true,
      }]
  acoes.push({ rotulo: 'Rever a meta', href: '/v2/metas' })

  return {
    para: 'dono',
    tipo: 'mentoria-dono',
    marco: `mentoria:${fim.ano}-${String(fim.mes).padStart(2, '0')}`,
    titulo: '3 meses abaixo da meta: quer ajuda de perto?',
    corpo: `A casa fez em média ${pct(mediaPct)} do bronze nos últimos 3 meses.`,
    blocos,
    acoes,
    dados: { mediaPct, acimaDoFeito },
  }
}
