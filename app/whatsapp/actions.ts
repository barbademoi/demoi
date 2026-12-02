'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { normalizarWhatsapp } from '@/lib/whatsapp'

/**
 * Grava o WhatsApp do dono.
 *
 * Valida de novo aqui, mesmo a tela já tendo validado: o que vem do navegador
 * nunca é prova de nada, e quem quiser mandar um POST direto encontra a mesma
 * régua. É a mesma função de `lib/whatsapp.ts`, então as duas pontas não têm
 * como divergir.
 */

export type Resposta = { erro: string } | never

export async function salvarWhatsapp(bruto: string): Promise<Resposta> {
  const checado = normalizarWhatsapp(bruto)
  if (!checado.ok) return { erro: checado.recado }

  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any)
    .from('usuarios')
    .update({ whatsapp: checado.numero, whatsapp_em: new Date().toISOString() })
    .eq('id', user.id)

  if (error) {
    console.error('[whatsapp] não deu pra gravar:', error)
    return { erro: 'Não deu pra salvar agora. Tente de novo em instantes.' }
  }

  redirect('/dashboard')
}
