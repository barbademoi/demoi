import { redirect } from 'next/navigation'

/** Os acessos e as aprovações foram para a Demôi Fire (a central do admin no BarberMeta). */
export default function Acessos() {
  redirect('/admin/vendas/acessos')
}
