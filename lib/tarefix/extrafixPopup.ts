import { LANCAMENTO, momentoDoLancamento, type Momento } from '@/lib/tarefix/extrafixLancamento'

/**
 * Popup do Extrafix nos painéis do dono (BarberMeta e Tarefix). Regras puras.
 * - No máximo 1 vez por dia, com botão de fechar.
 * - Quem clicou no botão não vê mais naquela fase (volta na próxima).
 * - Não aparece pra quem já tem o Extrafix.
 * - O texto muda com a fase do lançamento (config única).
 */
export type EstadoPopup = { dia: string; clicouEm: string }
export type OndePopup = 'barbermeta' | 'tarefix'

export function podeMostrarPopupExtrafix(e: EstadoPopup, hoje: string, agora: Date): boolean {
  return e.dia !== hoje && e.clicouEm !== momentoDoLancamento(agora)
}

export type TextoPopup = { titulo: string; texto: string; botao: string; href: string; novaAba: boolean }

export function textoDoPopup(momento: Momento, onde: OndePopup): TextoPopup {
  const ver = { botao: 'Ver o Extrafix', href: `/extrafix/comprar?o=popup-${onde}`, novaAba: false }
  if (momento === 'antes')
    return {
      titulo: 'Novo: Extrafix',
      texto: 'O app que lembra o barbeiro de oferecer os extras e comemora cada venda no celular dele. Abre sábado, 05/12, às 18h, com preço de lançamento.',
      botao: 'Entrar no grupo',
      href: LANCAMENTO.grupo,
      novaAba: true,
    }
  if (momento === 'aberto-ao-vivo') return { titulo: 'Extrafix: vendas abertas', texto: 'R$ 67 até segunda, 23h59. Quem comprar até segunda, 8h, faz a implantação ao vivo comigo.', ...ver }
  if (momento === 'ultimas-horas') return { titulo: 'Últimas horas do Extrafix a R$ 67', texto: 'Até hoje, 23h59. Depois, R$ 97.', ...ver }
  return { titulo: 'Extrafix', texto: 'O app que lembra o barbeiro de oferecer os extras. R$ 97, acesso de 1 ano.', ...ver }
}

/** O lançamento ainda está no ar? (o popup do Tarefix espera até lá) */
export const FIM_DO_LANCAMENTO_POPUP = new Date('2026-12-08T00:00:00-03:00').getTime()
export function lancamentoExtrafixNoAr(agora: number = Date.now()): boolean {
  return agora < FIM_DO_LANCAMENTO_POPUP
}
