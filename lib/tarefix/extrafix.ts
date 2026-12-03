import { hojeSP, somarDias } from '@/lib/tarefix/datas'

/**
 * EXTRAFIX = o módulo de plano de vendas, vendido também separado do Tarefix.
 * - Liberado: empresas.extrafix = true e, se tiver data, ainda dentro da
 *   validade (assinatura anual). Sem data = liberado pelo admin, sem vencer.
 * - Conta só Extrafix: empresas.tarefix = false (as telas de tarefas somem).
 */
export const NOME_EXTRAFIX = 'EXTRAFIX'
/** Ícone das notificações do Extrafix (vendas e lembretes). */
export const ICONE_EXTRAFIX = '/extrafix/icone-192.png'

type EmpresaProdutos = { extrafix?: boolean | null; extrafix_ate?: string | null; tarefix?: boolean | null } | null | undefined

export function extrafixLiberado(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  if (empresa?.extrafix !== true) return false
  return !empresa.extrafix_ate || empresa.extrafix_ate >= hoje
}

/** Tinha o Extrafix e a assinatura venceu (mostra a renovação). */
export function extrafixVencido(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  return empresa?.extrafix === true && Boolean(empresa.extrafix_ate) && (empresa.extrafix_ate as string) < hoje
}

/** A empresa usa as tarefas do Tarefix? (conta só Extrafix = não) */
export function tarefixLiberado(empresa: EmpresaProdutos): boolean {
  return empresa?.tarefix !== false
}

/** Nova validade de 1 ano: a partir de hoje, ou somando à que ainda não venceu. */
export function validadeMaisUmAno(atual: string | null | undefined, hoje: string = hojeSP()): string {
  const base = atual && atual >= hoje ? atual : hoje
  const [a, m, d] = base.split('-').map(Number)
  const alvo = `${a + 1}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  // 29/02 + 1 ano → 28/02
  return /-02-29$/.test(alvo) ? somarDias(`${a + 1}-03-01`, -1) : alvo
}

export const AVISO_BLOQUEADO = 'O EXTRAFIX estará disponível em breve.'
export const AVISO_VENCIDO = 'A assinatura do EXTRAFIX venceu. Renove para continuar.'

/** Mensagem certa quando o Extrafix não está liberado (vencido ou ainda não liberado). */
export function motivoBloqueio(empresa: EmpresaProdutos): string {
  return extrafixVencido(empresa) ? AVISO_VENCIDO : AVISO_BLOQUEADO
}

// Preço e datas do lançamento: lib/tarefix/extrafixLancamento.ts

/** Conta só Extrafix: até 10 pessoas ativas na equipe. */
export const LIMITE_EQUIPE_EXTRAFIX = 10
export const AVISO_LIMITE_EQUIPE = 'Seu acesso tem até 10 pessoas. Fala com o Carlos no WhatsApp: (35) 99824-8211.'

/** Limite de pessoas ativas da equipe (null = sem limite: quem usa o Tarefix). */
export function limiteDaEquipe(empresa: EmpresaProdutos): number | null {
  return tarefixLiberado(empresa) ? null : LIMITE_EQUIPE_EXTRAFIX
}

/** Pode ter mais uma pessoa ativa? `ativos` = quantos já estão ativos (sem contar o dono). */
export function cabeMaisUm(empresa: EmpresaProdutos, ativos: number): boolean {
  const limite = limiteDaEquipe(empresa)
  return limite === null || ativos < limite
}
