import { hojeSP, somarDias } from '@/lib/tarefix/datas'

/**
 * EXTRAFIX = o módulo de plano de vendas, vendido também separado do Tarefix.
 * - Liberado: empresas.extrafix = true e, se tiver data, ainda dentro da
 *   validade (assinatura anual). Sem data = liberado pelo admin, sem vencer.
 * - Conta só Extrafix: empresas.tarefix = false (as telas de tarefas somem).
 * TAREFIX anual: empresas.tarefix_ate (sem data = não vence: conta do admin).
 * Venceu, ainda roda por 3 dias de tolerância; depois as tarefas param.
 */
export const NOME_EXTRAFIX = 'EXTRAFIX'
/** Ícone das notificações do Extrafix (vendas e lembretes). */
export const ICONE_EXTRAFIX = '/extrafix/icone-192.png'

type EmpresaProdutos = { extrafix?: boolean | null; extrafix_ate?: string | null; tarefix?: boolean | null; tarefix_ate?: string | null } | null | undefined

export function extrafixLiberado(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  if (empresa?.extrafix !== true) return false
  return !empresa.extrafix_ate || empresa.extrafix_ate >= hoje
}

/** Tinha o Extrafix e a assinatura venceu (mostra a renovação). */
export function extrafixVencido(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  return empresa?.extrafix === true && Boolean(empresa.extrafix_ate) && (empresa.extrafix_ate as string) < hoje
}

/** Dias de uso depois do vencimento do Tarefix (o tempo de renovar sem parar a equipe). */
export const TOLERANCIA_TAREFIX_DIAS = 3
/** A renovação do Tarefix aparece 30 dias antes de vencer. */
export const JANELA_RENOVACAO_TAREFIX_DIAS = 30

const diaUTC = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))

/** Dias até o Tarefix vencer (negativo: já venceu). null = não usa ou não vence. */
export function diasDoTarefix(empresa: EmpresaProdutos, hoje: string = hojeSP()): number | null {
  if (empresa?.tarefix === false || !empresa?.tarefix_ate) return null
  return Math.round((diaUTC(empresa.tarefix_ate) - diaUTC(hoje)) / 86_400_000)
}

/** Tinha o Tarefix e venceu (passou a tolerância): as tarefas param até renovar. */
export function tarefixVencido(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  return empresa?.tarefix !== false && Boolean(empresa?.tarefix_ate) && somarDias(empresa!.tarefix_ate as string, TOLERANCIA_TAREFIX_DIAS) < hoje
}

/** Já dá para renovar o Tarefix (vence em até 30 dias, ou venceu). */
export function renovarTarefix(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  const d = diasDoTarefix(empresa, hoje)
  return d !== null && d <= JANELA_RENOVACAO_TAREFIX_DIAS
}

/** Último dia de uso do Tarefix vencido (vencimento + tolerância). */
export const ultimoDiaDoTarefix = (ate: string) => somarDias(ate, TOLERANCIA_TAREFIX_DIAS)

/** A empresa usa as tarefas do Tarefix? (conta só Extrafix = não; Tarefix vencido = não) */
export function tarefixLiberado(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  return empresa?.tarefix !== false && !tarefixVencido(empresa, hoje)
}

/**
 * Como está o Tarefix da empresa: desligado (conta só Extrafix), sem
 * vencimento (admin), em dia, perto de vencer (renovação aberta), vencido
 * na tolerância (ainda roda) ou pausado (as tarefas pararam).
 */
export type SituacaoTarefix =
  | { estado: 'desligado' | 'sem-vencimento' }
  | { estado: 'em-dia' | 'renovar' | 'tolerancia' | 'pausado'; ate: string; dias: number; ultimoDia: string }

export function situacaoDoTarefix(empresa: EmpresaProdutos, hoje: string = hojeSP()): SituacaoTarefix {
  if (empresa?.tarefix === false) return { estado: 'desligado' }
  if (!empresa?.tarefix_ate) return { estado: 'sem-vencimento' }
  const ate = empresa.tarefix_ate
  const dias = diasDoTarefix(empresa, hoje) as number
  const estado = tarefixVencido(empresa, hoje) ? 'pausado' : dias < 0 ? 'tolerancia' : dias <= JANELA_RENOVACAO_TAREFIX_DIAS ? 'renovar' : 'em-dia'
  return { estado, ate, dias, ultimoDia: ultimoDiaDoTarefix(ate) }
}

/** Tarefix vencido e sem o Extrafix: o painel mostra só a renovação. */
export function painelPausado(empresa: EmpresaProdutos, hoje: string = hojeSP()): boolean {
  return tarefixVencido(empresa, hoje) && !extrafixLiberado(empresa, hoje)
}

/** A marca do painel: Extrafix só quando é o Extrafix que está funcionando. */
export function marcaDoPainel(empresa: EmpresaProdutos, hoje: string = hojeSP()): 'tarefix' | 'extrafix' {
  return tarefixLiberado(empresa, hoje) || painelPausado(empresa, hoje) ? 'tarefix' : 'extrafix'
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
