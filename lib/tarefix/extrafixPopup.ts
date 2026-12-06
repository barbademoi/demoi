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

/** Segunda, 07/12 (dia do fechamento) no horário de Brasília? Aí o texto diz "último dia". */
function ehUltimoDia(agora: Date): boolean {
  const dia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d)
  return dia(agora) === dia(new Date(LANCAMENTO.fechamento))
}

export function textoDoPopup(momento: Momento, onde: OndePopup, agora: Date = new Date()): TextoPopup {
  const ver = { botao: 'Ver o Extrafix', href: `/extrafix/comprar?o=popup-${onde}`, novaAba: false }
  const garantir = { ...ver, botao: 'Garantir a R$ 67' }
  if (momento === 'antes')
    return {
      titulo: 'Novo: Extrafix',
      texto: 'O app que lembra o barbeiro de oferecer os extras e comemora cada venda no celular dele. Abre sábado, 05/12, às 18h, com preço de lançamento.',
      botao: 'Entrar no grupo',
      href: LANCAMENTO.grupo,
      novaAba: true,
    }
  // lançamento: dezembro é o mês de mais movimento, e fazer a equipe vender é papel do dono
  if (momento === 'aberto-ao-vivo' && ehUltimoDia(agora))
    return {
      titulo: 'Último dia: Extrafix a R$ 67',
      texto: 'Dezembro é o mês de mais movimento na barbearia. Comprando até 8h, você faz a implantação ao vivo comigo às 8h30. Depois de hoje, R$ 97.',
      ...garantir,
    }
  if (momento === 'aberto-ao-vivo')
    return {
      titulo: 'Dezembro é o mês que mais vende. Sua equipe vai aproveitar?',
      texto: 'O Extrafix lembra cada barbeiro de oferecer os extras, com a frase pronta, e comemora cada venda. Fazer a equipe vender é papel do dono. R$ 67 só até segunda, 23h59 (depois, R$ 97). Comprando até segunda, 8h, a implantação é ao vivo comigo.',
      ...ver,
      botao: 'Quero o Extrafix a R$ 67',
    }
  if (momento === 'ultimas-horas')
    return {
      titulo: 'Último dia: Extrafix a R$ 67',
      texto: 'Só até hoje, 23h59. Depois, R$ 97. Dezembro é o mês que mais vende: coloque cada barbeiro oferecendo os extras em todo atendimento, com a frase pronta no celular.',
      ...garantir,
    }
  return { titulo: 'Extrafix', texto: 'O app que lembra o barbeiro de oferecer os extras. R$ 97, acesso de 1 ano.', ...ver }
}

/** O lançamento ainda está no ar? (o popup do Tarefix espera até lá) */
export const FIM_DO_LANCAMENTO_POPUP = new Date('2026-12-08T00:00:00-03:00').getTime()
export function lancamentoExtrafixNoAr(agora: number = Date.now()): boolean {
  return agora < FIM_DO_LANCAMENTO_POPUP
}
