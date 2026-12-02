import { redirect } from 'next/navigation'
import { tarefixLiberado } from '@/lib/tarefix/extrafix'

/** Telas de tarefas: conta só Extrafix vai para o painel de vendas. */
export function exigirTarefix(empresa: { tarefix?: boolean | null }) {
  if (!tarefixLiberado(empresa)) redirect('/tarefix/painel/vendas')
}
