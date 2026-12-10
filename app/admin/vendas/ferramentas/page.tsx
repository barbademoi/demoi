import Link from 'next/link'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { Titulo } from '../pecas'
import Fechamento from './Fechamento'
import { trocarBaseFire } from '@/lib/centralVendas/rota'

export const metadata = { title: 'Ferramentas' }
export const dynamic = 'force-dynamic'

type Ferramenta = { href: string; nome: string; desc: string; icone: React.ReactNode }

const I = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>{d}</svg>
)

const GRUPOS: { titulo: string; itens: Ferramenta[] }[] = [
  {
    titulo: 'BarberMeta 2.0',
    itens: [
      { href: '/admin/vendas/bm2', nome: 'Admin 2 (BarberMeta 2.0)', desc: 'O login que abre no 2.0 com os números da sua barbearia, e os links novos dos barbeiros.', icone: I(<><path d="M12 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 14.4 7.2 16.9l.9-5.4L4.2 7.7l5.4-.8z" /><path d="M8 21h8" /></>) },
    ],
  },
  {
    titulo: 'Acessos e pagamentos (telas antigas)',
    itens: [
      { href: '/admin/cortesias', nome: 'Conceder acesso ao BarberMeta', desc: 'Cortesia vitalícia e Plus para qualquer conta.', icone: I(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" /></>) },
      { href: '/admin/tarefix', nome: 'Pagamentos do Tarefix', desc: 'Pedidos antigos por Pix dos clientes do BarberMeta.', icone: I(<><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>) },
      { href: '/admin/brindoleta', nome: 'Pagamentos da Brindoleta', desc: 'Conferir o Pix e liberar a roleta.', icone: I(<><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6 3" /></>) },
      { href: '/admin/assinaturas', nome: 'Assinaturas', desc: 'Quem está vencendo, em carência ou bloqueado.', icone: I(<><path d="M21 12a9 9 0 1 1-9-9" /><path d="M21 3v6h-6" /></>) },
      { href: '/admin/unidades', nome: 'Juntar unidades', desc: 'Várias barbearias num login só.', icone: I(<path d="M7 7h11l-3-3M17 17H6l3 3" />) },
      { href: '/admin/contas', nome: 'Contas', desc: 'Criar acesso manual, sem passar pela compra.', icone: I(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>) },
    ],
  },
  {
    titulo: 'Clientes',
    itens: [
      { href: '/admin/saude-clientes', nome: 'Saúde dos clientes', desc: 'Quem está usando, esfriando ou sumindo.', icone: I(<path d="M3 12h4l2-7 4 14 2-7h6" />) },
      { href: '/admin/uso', nome: 'Uso das barbearias', desc: 'Quem usa todo dia e quem comprou e parou.', icone: I(<path d="M18 20V10M12 20V4M6 20v-6" />) },
      { href: '/admin/crescimento', nome: 'Crescimento', desc: 'Quanto as barbearias cresceram, mês a mês.', icone: I(<><path d="m23 6-9.5 9.5-5-5L1 18" /><path d="M17 6h6v6" /></>) },
      { href: '/admin/whatsapps', nome: 'WhatsApp dos donos', desc: 'Lista e exportação em CSV.', icone: I(<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.9-.9L3 21l1.9-5A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5Z" />) },
      { href: '/admin/chat', nome: 'Chat dos assinantes', desc: 'Comunicado para todos e suporte 1 a 1.', icone: I(<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />) },
    ],
  },
  {
    titulo: 'Mentoria e conteúdo',
    itens: [
      { href: '/tarefix/painel/mentoria', nome: 'Mentoria', desc: 'Mentorados, missões, entregas e reuniões.', icone: I(<><path d="M22 10 12 5 2 10l10 5 10-5z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></>) },
      { href: '/admin/treinamentos', nome: 'Treinamentos', desc: 'Os vídeos de treinamento dos apps.', icone: I(<><polygon points="5 3 19 12 5 21 5 3" /></>) },
    ],
  },
]

/** Os atalhos de admin que moravam no menu do BarberMeta e no Tarefix, num lugar só. */
export default async function FerramentasPage() {
  await exigirAdminCentral()
  const { data: ultimos } = await createTarefixAdmin()
    .from('central_fechamentos')
    .select('dia, titulo, corpo, enviado_em, aparelhos')
    .order('dia', { ascending: false })
    .limit(3)
  return (
    <>
      <Titulo titulo="Ferramentas">
        <p className="text-sm text-fire-suave">As outras telas de admin do BarberMeta e do Tarefix. Acessos e aprovações de pagamento agora ficam nas abas Acessos e Pagamentos.</p>
      </Titulo>
      <div className="space-y-6">
        <Fechamento ultimos={(ultimos ?? []) as { dia: string; titulo: string; corpo: string; enviado_em: string | null; aparelhos: number | null }[]} />
        {GRUPOS.map((g) => (
          <section key={g.titulo}>
            <h2 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-fire-suave">{g.titulo}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.itens.map((t) => (
                <Link key={t.href} href={trocarBaseFire(t.href)} className="fire-painel group flex items-start gap-3 p-4 transition hover:border-fire-marca/45">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-fire-marca/30 bg-fire-marca/10 text-fire-marca-clara transition group-hover:shadow-[0_0_16px_-2px_rgb(var(--fire-marca)/0.6)]">
                    {t.icone}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fire-texto">{t.nome}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-fire-suave">{t.desc}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
