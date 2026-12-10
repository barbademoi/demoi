import { BASE_FIRE_V2, usarBaseFire } from '@/lib/centralVendas/rota'

/**
 * Envolve uma tela da Central dentro do 2.0: marca a base dos links desta
 * requisição (/v2/fire) e dá o respiro lateral das telas do 2.0.
 */
export default function MolduraCentral({ children }: { children: React.ReactNode }) {
  usarBaseFire(BASE_FIRE_V2)
  return <div className="min-w-0 px-4 pb-8 pt-2">{children}</div>
}
