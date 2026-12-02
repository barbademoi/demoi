/**
 * EXTRAFIX = o módulo de plano de vendas do Tarefix.
 * Só funciona para as empresas que o admin liberou (empresas.extrafix);
 * para as outras aparece com cadeado e o aviso "em breve".
 */
export const NOME_EXTRAFIX = 'EXTRAFIX'

export function extrafixLiberado(empresa: { extrafix?: boolean | null } | null | undefined): boolean {
  return empresa?.extrafix === true
}

export const AVISO_BLOQUEADO = 'O EXTRAFIX estará disponível em breve.'
