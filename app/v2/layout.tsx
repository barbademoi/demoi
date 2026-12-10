import type { Metadata, Viewport } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { verificarAssinatura } from '@/lib/assinatura/verificar'
import { unidadeAbertaVencidaBM } from '@/lib/unidadesBM/servidor'
import { barbeariaTemBm2, loginEhBm2 } from '@/lib/bm2/acesso'
import { metalDaBarbearia } from '@/lib/bm2/metal'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import { fonteTitulo } from '@/components/bm2/fontes'
import { ScriptTema } from '@/components/bm2/ScriptTema'
import NavDono from '@/components/bm2/NavDono'
import OfertaAppsPopup from '@/components/apps/OfertaAppsPopup'
import '@/components/bm2/bm2.css'

// A trava lê a sessão a cada request.
export const dynamic = 'force-dynamic'
// Perto do banco (mesma escolha do Tarefix): cada tela faz várias leituras.
export const preferredRegion = 'pdx1'

export const metadata: Metadata = {
  title: 'BarberMeta 2.0',
  manifest: '/v2/manifest.webmanifest',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#080A0E',
}

/**
 * Casca do BarberMeta 2.0 (painel do dono).
 *
 * Só entra o login marcado como 2.0 (o "admin 2", criado na Central) de uma
 * barbearia com o 2.0 ligado. O login de sempre do dono nunca chega aqui: o
 * /dashboard dele segue igual. As mesmas travas do /dashboard valem aqui
 * (assinatura, WhatsApp, unidade vencida).
 */
export default async function LayoutV2({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?proximo=/v2')
  if (!loginEhBm2(user)) redirect('/dashboard')

  const acesso = await verificarAssinatura()
  if (!acesso.liberado) redirect('/assinatura')
  if (acesso.whatsappPendente) redirect('/whatsapp')

  // ?v1=1 para não voltar para cá pelo middleware.
  if (!(await barbeariaTemBm2(supabase, acesso.barbeariaId))) redirect('/dashboard?v1=1')

  if (acesso.userId && acesso.barbeariaId) {
    const vencida = await unidadeAbertaVencidaBM(createAdminClient(), acesso.userId, acesso.barbeariaId)
    if (vencida) redirect('/unidades?vencida=1')
  }

  const [metal, fire] = await Promise.all([
    metalDaBarbearia(createAdminClient(), acesso.barbeariaId),
    // a Demôi Fire aparece no menu só para o admin (o admin 2 dele)
    usuarioEhAdminFire(user),
  ])

  return (
    <div className={`bm2 ${fonteTitulo.variable} min-h-dvh`} data-b2-metal={metal}>
      <ScriptTema />
      <div className="b2-com-lateral">
        <div className="mx-auto w-full max-w-[560px] lg:max-w-[1160px] lg:px-4 b2-sob-nav">{children}</div>
      </div>
      <NavDono fire={fire} />
      <OfertaAppsPopup onde="barbermeta" paginas={['/v2', '/v2/*']} />
    </div>
  )
}
