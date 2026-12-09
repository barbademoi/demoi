import { createAdminClient } from '@/lib/supabase/admin'
import { carregarBaseBarbeiro, carregarMenuBarbeiro } from '@/lib/bm2/ferramentas'
import NavBarbeiro from '@/components/bm2/NavBarbeiro'

/**
 * Casca das telas do barbeiro no 2.0: a barra de baixo com as ferramentas.
 * Link que não existe (ou barbearia sem o 2.0) segue sem a barra: a própria
 * página responde com "não encontrado" ou manda para o /b de sempre.
 */
export default async function LayoutBarbeiroV2({ children, params }: { children: React.ReactNode; params: { codigo: string } }) {
  const db = createAdminClient()
  const r = await carregarBaseBarbeiro(db, params.codigo)
  if (r.tipo !== 'ok') return <>{children}</>
  const menu = await carregarMenuBarbeiro(db, r.base)
  return (
    <>
      <div className="b2-sob-nav">{children}</div>
      <NavBarbeiro codigo={r.base.eu.codigo} menu={{ lancar: menu.lancar, recados: menu.recados, naoVistos: menu.naoVistos }} />
    </>
  )
}
