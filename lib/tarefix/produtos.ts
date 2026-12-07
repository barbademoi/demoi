import { redirect } from 'next/navigation'
import { painelPausado, tarefixLiberado } from '@/lib/tarefix/extrafix'

/**
 * Telas de tarefas: conta só Extrafix vai para o painel de vendas; Tarefix
 * vencido sem o Extrafix vai para a renovação.
 */
export function exigirTarefix(empresa: { tarefix?: boolean | null; tarefix_ate?: string | null; extrafix?: boolean | null; extrafix_ate?: string | null }) {
  if (painelPausado(empresa)) redirect('/tarefix/painel/renovar')
  if (!tarefixLiberado(empresa)) redirect('/tarefix/painel/vendas')
}
