import { nomeDoProdutoCheckout, type LinhaCheckout, type VendaCentral } from './regras'

/**
 * ABA PAGAMENTOS da Demôi Fire: o que precisa de atenção no dinheiro.
 *  - abertos sem pagar: abriu o checkout e não pagou (recuperar no WhatsApp);
 *  - pagos a menos: a InfinitePay confirmou um valor menor que o do pedido;
 *  - reembolsos do período.
 * Lógica pura (quem lê o banco é a página).
 */

export type LinhaPagamento = LinhaCheckout & { checkout_url: string | null; motivo: string | null }

export type Aberto = {
  id: string
  produto: string
  nome: string
  empresa: string | null
  email: string | null
  whatsapp: string | null
  valorCentavos: number
  criadoEm: string
  checkoutUrl: string | null
  /** dias desde o pedido */
  dias: number
}

/** Até quantos dias um pedido aberto ainda vale a pena recuperar. */
export const DIAS_RECUPERAR = 30

export function abertosSemPagar(linhas: LinhaPagamento[], agora: Date, dias = DIAS_RECUPERAR): Aberto[] {
  const limite = agora.getTime() - dias * 86_400_000
  return linhas
    .filter((v) => v.status === 'pendente' && !v.pago_em && !v.simulado && new Date(v.criado_em).getTime() >= limite)
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .map((v) => ({
      id: v.id,
      produto: nomeDoProdutoCheckout(v.produto, v.detalhes),
      nome: (v.nome || v.empresa || 'Sem nome').trim(),
      empresa: v.empresa?.trim() || null,
      email: v.email,
      whatsapp: v.whatsapp,
      valorCentavos: v.valor_centavos ?? 0,
      criadoEm: v.criado_em,
      checkoutUrl: v.checkout_url,
      dias: Math.floor((agora.getTime() - new Date(v.criado_em).getTime()) / 86_400_000),
    }))
}

export type PagoAMenos = { id: string; produto: string; nome: string; pedidoCentavos: number; pagoCentavos: number; faltaCentavos: number; pagoEm: string; status: string }

/** Pagou menos que o pedido (centavos de arredondamento não contam). */
export function pagosAMenos(linhas: LinhaPagamento[]): PagoAMenos[] {
  return linhas
    .filter((v) => !v.simulado && v.pago_em && v.pago_centavos !== null && v.valor_centavos !== null && v.valor_centavos - v.pago_centavos > 100)
    .sort((a, b) => (b.pago_em as string).localeCompare(a.pago_em as string))
    .map((v) => ({
      id: v.id,
      produto: nomeDoProdutoCheckout(v.produto, v.detalhes),
      nome: (v.empresa || v.nome || '').trim(),
      pedidoCentavos: v.valor_centavos as number,
      pagoCentavos: v.pago_centavos as number,
      faltaCentavos: (v.valor_centavos as number) - (v.pago_centavos as number),
      pagoEm: v.pago_em as string,
      status: v.status,
    }))
}

/** Reembolsos (checkout e Hotmart) entre duas datas ISO. */
export function reembolsosEntre(vendas: VendaCentral[], inicio: Date, fim: Date): VendaCentral[] {
  return vendas.filter((v) => v.status === 'reembolsado' && new Date(v.data) >= inicio && new Date(v.data) < fim).sort((a, b) => b.data.localeCompare(a.data))
}

/** Mensagem de recuperação para quem abriu o checkout e não pagou. */
export function mensagemRecuperacao(a: Pick<Aberto, 'nome' | 'produto' | 'checkoutUrl'>): string {
  const primeiro = a.nome.trim().split(/\s+/)[0]
  const oi = primeiro ? `Oi, ${primeiro}!` : 'Oi!'
  const base = `${oi} Aqui é o Carlos, da Demôi. Vi que você começou o pedido do ${a.produto} e não chegou a finalizar. Ficou alguma dúvida? Posso te ajudar.`
  return a.checkoutUrl ? `${base}\n\nSe quiser terminar agora, o link é este (Pix ou cartão): ${a.checkoutUrl}` : base
}
