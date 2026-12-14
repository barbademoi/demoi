import { createAdminClient } from '@/lib/supabase/admin'
import { carregarBaseBarbeiro, carregarMenuBarbeiro } from '@/lib/bm2/ferramentas'
import NavBarbeiro from '@/components/bm2/NavBarbeiro'
import { metalDaBarbearia } from '@/lib/bm2/metal'

/**
 * Casca das telas do barbeiro no 2.0: a barra de baixo com as ferramentas.
 * Link que não existe (ou barbearia sem o 2.0) segue sem a barra: a própria
 * página responde com "não encontrado" ou manda para o /b de sempre.
 */
export default async function LayoutBarbeiroV2({ children, params }: { children: React.ReactNode; params: { codigo: string } }) {
  const db = createAdminClient()
  const r = await carregarBaseBarbeiro(db, params.codigo)
  if (r.tipo !== 'ok') return <>{children}</>
  const [menu, metal] = await Promise.all([carregarMenuBarbeiro(db, r.base), metalDaBarbearia(db, r.base.barbearia.id)])
  // O metal escolhido pelo dono vale aqui também (display: contents não muda o layout).
  return (
    <div className="contents" data-b2-metal={metal}>
      <div className="b2-sob-nav">{children}</div>
      <NavBarbeiro codigo={r.base.eu.codigo} menu={{ lancar: menu.lancar, vender: menu.vender, recados: menu.recados, naoVistos: menu.naoVistos }} />
    </div>
  )
}
