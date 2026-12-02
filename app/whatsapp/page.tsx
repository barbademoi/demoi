import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import FormularioWhatsapp from './FormularioWhatsapp'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Seu WhatsApp — BarberMeta' }

/**
 * A TELA OBRIGATÓRIA DO WHATSAPP.
 *
 * Mora fora de /dashboard de propósito: se estivesse dentro, o layout que
 * manda pra cá mandaria pra cá de novo, e o dono ficaria rodando em círculo.
 *
 * Quem já informou não vê esta tela — volta pro dashboard. Assim o endereço
 * pode ser aberto à mão sem virar um beco.
 */
export default async function WhatsappPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('usuarios')
    .select('whatsapp')
    .eq('id', user.id)
    .maybeSingle()

  // Erro de leitura não prende ninguém aqui: na dúvida, segue pro sistema.
  // É a mesma escolha do `verificarAssinatura` — instabilidade nossa não
  // vira tranca na barbearia do cliente.
  if (error) redirect('/dashboard')

  const jaTem = String((data as { whatsapp?: string | null } | null)?.whatsapp ?? '').trim() !== ''
  if (jaTem) redirect('/dashboard')

  return <FormularioWhatsapp />
}
