'use server'

import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { dentroDoLimite } from '@/lib/tarefix/cadastro'
import { agoraDoLancamento } from '@/lib/tarefix/extrafixAgora'
import { registrarCompraExtrafix } from '@/lib/tarefix/extrafixCompra'
import type { DadosCompra } from '@/lib/tarefix/extrafixCompraRegras'

/**
 * "Já paguei": registra a compra como pendente e avisa o admin no celular.
 * O preço sai do relógio do servidor (o ?agora= de teste só vale pro admin).
 */
export async function registrarCompra(d: DadosCompra, agoraParam: string | null, precoVisto: number | null): Promise<{ ok: true; valor: number } | { ok: false; erro: string }> {
  const { agora, simulado } = await agoraDoLancamento(agoraParam)
  return registrarCompraExtrafix(d, { agora, simulado: Boolean(simulado), precoVisto }, async () => (simulado ? true : dentroDoLimite(createTarefixAdmin())))
}
