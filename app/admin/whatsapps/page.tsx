import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import ListaWhatsapps, { type LinhaWhatsapp } from './ListaWhatsapps'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Admin — WhatsApps' }

/**
 * A LISTA DE WHATSAPP DOS DONOS, PRO ADMIN.
 *
 * Só quem tem `role = 'admin'` entra — a mesma trava das outras telas de
 * admin, conferida AQUI, no servidor. Esconder o link no menu não protege
 * nada: quem digitar o endereço cai nesta checagem.
 *
 * ── POR QUE service_role PRA LER ────────────────────────────────────────────
 * A RLS de `usuarios` escopa cada conta à própria linha, que é o certo pro
 * dono. O admin precisa ver as 650, e furar a RLS com uma policy nova só pra
 * isso espalharia a decisão de acesso por mais um lugar. Aqui a regra fica
 * visível em uma linha, logo acima da leitura.
 */
export default async function AdminWhatsappsPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: eu } = await (supabase as any)
    .from('usuarios').select('role').eq('id', user.id).maybeSingle()
  if ((eu as { role?: string } | null)?.role !== 'admin' && !(await usuarioEhAdminFire(user))) redirect('/dashboard')

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = createAdminClient()

  // Tolerante à migration 064 não ter rodado: sem a coluna, o PostgREST
  // recusaria a consulta inteira e a tela quebraria em vez de explicar.
  const BASE = 'id, email, tipo_acesso, status_assinatura, created_at, barbearias(nome, cidade, estado)'
  let semColuna = false
  let { data, error } = await admin.from('usuarios').select(`${BASE}, whatsapp, whatsapp_em`).order('created_at', { ascending: false })
  if (error) {
    semColuna = true
    ;({ data, error } = await admin.from('usuarios').select(BASE).order('created_at', { ascending: false }))
  }
  if (error) {
    console.error('[admin/whatsapps] falha ao listar:', error)
  }

  type Bruta = {
    id: string; email: string | null
    tipo_acesso: string | null; status_assinatura: string | null; created_at: string | null
    whatsapp?: string | null; whatsapp_em?: string | null
    barbearias: { nome: string | null; cidade: string | null; estado: string | null } | null
  }

  const linhas: LinhaWhatsapp[] = ((data ?? []) as Bruta[]).map((u) => ({
    email: u.email ?? '',
    barbearia: u.barbearias?.nome ?? '',
    cidade: [u.barbearias?.cidade, u.barbearias?.estado].filter(Boolean).join('/'),
    whatsapp: (u.whatsapp ?? '') || '',
    informadoEm: u.whatsapp_em ? u.whatsapp_em.slice(0, 10) : '',
    tipoAcesso: u.tipo_acesso ?? '',
    status: u.status_assinatura ?? '',
    cadastroEm: u.created_at ? u.created_at.slice(0, 10) : '',
  }))

  return <ListaWhatsapps linhas={linhas} semColuna={semColuna} />
}
