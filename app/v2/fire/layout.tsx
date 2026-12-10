import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import Icone from '@/components/bm2/Icone'
import AbasFire from './AbasFire'
import LinksFireV2 from './LinksFireV2'

/**
 * DEMÔI FIRE dentro do 2.0 (/v2/fire/*): o painel e todas as abas da Central
 * (as mesmas telas do app laranja), vestidas com o metal da barbearia.
 * Só para o admin e o Admin 2 dele.
 */
export default async function LayoutFireV2({ children }: { children: React.ReactNode }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!(await usuarioEhAdminFire(user))) redirect('/v2')

  return (
    <div className="fire-theme fire-v2 min-w-0">
      <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
        <span className="b2-metal-fundo grid h-10 w-10 shrink-0 place-items-center rounded-full text-b2-sobre-ouro" aria-hidden>
          <Icone nome="fogo" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="b2-titulo truncate text-[20px] font-bold leading-tight">Demôi Fire</p>
          <p className="truncate text-[13px] text-b2-suave">Central do admin, sem sair do 2.0</p>
        </div>
      </header>
      <AbasFire />
      <LinksFireV2 />
      {children}
    </div>
  )
}
