import type { Metadata, Viewport } from 'next'
import { fonteTitulo } from '@/components/bm2/fontes'
import { LogoBarberMeta } from '@/components/marca/BarberMeta'
import { ZAP_SUPORTE_COMPRA } from '@/lib/compra/email'
import RaioXCliente from './RaioXCliente'
import '@/components/bm2/bm2.css'

/**
 * /raio-x · raio-x grátis da barbearia, sem login. O visitante sobe o
 * relatório do sistema de gestão e vê o que o BarberMeta enxerga. O arquivo
 * é lido sem IA e descartado (app/api/raio-x, lib/bm2/raioX).
 */
export const metadata: Metadata = {
  title: 'Raio-x grátis da sua barbearia · BarberMeta',
  description: 'Suba o relatório do seu sistema e veja em 1 minuto o faturamento de cada barbeiro, o ticket, o dinheiro que está ficando na mesa e quanto o BarberMeta pode trazer a mais. Sem cadastro, nada é guardado.',
}

export const viewport: Viewport = { themeColor: '#080A0E' }

export default function PaginaRaioX() {
  return (
    <div className={`bm2 ${fonteTitulo.variable} min-h-dvh`} data-b2-metal="ouro">
      <main className="mx-auto flex w-full max-w-[720px] flex-col gap-6 px-4 pb-16 pt-8">
        <p className="flex justify-center">
          <LogoBarberMeta altura={34} />
        </p>
        <header className="space-y-3 text-center">
          <p className="text-[12px] font-extrabold uppercase tracking-[0.18em] text-ouro-texto">Raio-x grátis</p>
          <h1 className="b2-titulo text-[30px] leading-[1.1] sm:text-[38px]">Quanto dinheiro a sua barbearia está deixando na mesa?</h1>
          <p className="mx-auto max-w-[520px] text-[15px] leading-relaxed text-suave">
            Suba os relatórios do seu sistema (Agenda Serviço, AppBarber, Cash Barber, Trinks…), de 1 a 3 meses, e veja na hora o faturamento e o ticket de cada barbeiro, onde está o dinheiro que não entrou e quanto o BarberMeta pode trazer a mais por mês.
          </p>
        </header>
        <RaioXCliente whatsapp={ZAP_SUPORTE_COMPRA} />
      </main>
    </div>
  )
}
