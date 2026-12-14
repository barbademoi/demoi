'use server'

import { revalidatePath } from 'next/cache'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { lancarDiaComoDono } from '@/app/dashboard/lancamentos-barbeiro/actions'
import { fecharMes, reabrirMes } from '@/app/dashboard/fechar-mes/actions'
import { cicloDeData, hojeBrasil } from '@/lib/ciclo'
import { estaFechado } from '@/lib/mesFechado'
import { dataLocalStr } from '@/lib/utils'

function atualizar() {
  revalidatePath('/v2', 'layout')
  revalidatePath('/b2/[codigo]', 'layout')
}

/** O dono lança ou corrige os pontos de um dia de um barbeiro (quantidade 0 apaga o item). */
export async function lancarDiaV2(barbeiroId: string, data: string, itens: { servicoId: string; quantidade: number }[]): Promise<{ ok: true } | { erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { erro: quem.erro }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: 'Data inválida.' }
  if (data > dataLocalStr(hojeBrasil())) return { erro: 'Não dá para lançar um dia que ainda não chegou.' }
  const ciclo = cicloDeData(new Date(data + 'T12:00:00'), Number(quem.barbearia.dia_fechamento) || 1)
  const { fechado } = await estaFechado(quem.db, quem.barbearia.id, ciclo.mesRef, ciclo.anoRef)
  if (fechado) return { erro: 'Este mês está fechado. Reabra o mês para corrigir os pontos.' }
  const res = await lancarDiaComoDono({
    barbeiroId: String(barbeiroId),
    data,
    servicos: (itens ?? []).slice(0, 100).map((i) => ({ servico_id: String(i.servicoId), quantidade: Math.max(0, Math.min(999, Math.round(Number(i.quantidade) || 0))) })),
  })
  if (res && 'error' in res && res.error) return { erro: res.error }
  atualizar()
  return { ok: true }
}

export async function fecharMesV2(mes: number, ano: number, fechar: boolean): Promise<{ ok: true } | { erro: string }> {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return { erro: quem.erro }
  const res = fechar ? await fecharMes(Number(mes), Number(ano)) : await reabrirMes(Number(mes), Number(ano))
  if (res && 'error' in res && res.error) return { erro: res.error }
  atualizar()
  return { ok: true }
}
