import Link from 'next/link'
import { whatsappUrl } from '@/lib/suporte'

export const metadata = {
  title: 'Extensão BarberMeta: Agenda Serviço',
  description: 'O que a extensão faz e a política de privacidade.',
}

/**
 * Página pública da extensão "BarberMeta: Agenda Serviço": endereço do site da
 * extensão e da política de privacidade pedida pela Chrome Web Store.
 */
export default function PaginaExtensao() {
  return (
    <main className="min-h-screen bg-[#0F1117] px-4 py-10 text-[#EEF0F6]">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icone-192.png" alt="" width={48} height={48} className="rounded-xl" />
          <div>
            <h1 className="text-[22px] font-extrabold leading-tight">BarberMeta: Agenda Serviço</h1>
            <p className="text-[14px] text-[#8B8FA8]">Extensão para Chrome e Edge</p>
          </div>
        </div>

        <section className="mt-8 space-y-3 text-[15px] leading-relaxed text-[#C9CCD8]">
          <h2 className="text-[17px] font-bold text-[#EEF0F6]">O que ela faz</h2>
          <p>
            Leva o faturamento, a comissão e os atendimentos de cada barbeiro do relatório de faturamento do Agenda Serviço
            para o BarberMeta, o app de metas da barbearia. Assim o dono não precisa digitar esses números todo dia.
          </p>
          <p>
            A extensão lê o relatório na aba do Agenda Serviço em que o dono já está logado, no navegador dele. Ela só age
            quando o dono pede: pelo ícone da extensão ou pelo botão <strong>Atualizar do Agenda Serviço</strong> dentro do
            BarberMeta.
          </p>
          <p>
            Para usar, é preciso ter uma conta no BarberMeta e estar logado nela no mesmo navegador.{' '}
            <Link href="/v2/conectar/agenda-servico" className="font-semibold text-[#D4A85A] underline-offset-2 hover:underline">Passo a passo</Link>
          </p>
        </section>

        <section id="privacidade" className="mt-10 scroll-mt-6 space-y-3 text-[15px] leading-relaxed text-[#C9CCD8]">
          <h2 className="text-[17px] font-bold text-[#EEF0F6]">Política de privacidade</h2>
          <p className="text-[13px] text-[#8B8FA8]">Atualizada em 11 de dezembro de 2026.</p>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">O que a extensão lê</h3>
          <p>
            Somente a tela do relatório de faturamento do Agenda Serviço (agendas.link), quando o dono pede a atualização:
            o nome de cada profissional e os totais em reais de serviços, produtos, assinaturas, comissão e o número de
            atendimentos, além do período do relatório.
          </p>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">O que ela envia, e para onde</h3>
          <p>
            Esses totais vão apenas para o BarberMeta (barbermeta.com.br), para a conta do próprio dono logado, e ficam
            guardados para montar as metas e o ranking da barbearia. Nomes, telefones e outros dados de clientes do Agenda
            Serviço não são enviados.
          </p>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">Senhas</h3>
          <p>
            A extensão nunca pede, lê ou guarda a senha do Agenda Serviço nem a do BarberMeta. Ela usa o login que já está
            aberto no navegador.
          </p>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">O que fica guardado no navegador</h3>
          <p>
            O endereço da página do relatório, para abrir o mesmo relatório nas próximas atualizações, e as preferências da
            própria extensão. Tudo fica no armazenamento local da extensão, no computador do dono. Remover a extensão apaga
            esses dados.
          </p>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">O que ela não faz</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Não muda nada no Agenda Serviço.</li>
            <li>Não lê outros sites, nem o histórico de navegação.</li>
            <li>Não vende, não compartilha e não usa os dados para publicidade.</li>
          </ul>

          <h3 className="pt-2 font-semibold text-[#EEF0F6]">Apagar os dados</h3>
          <p>
            O dono pode corrigir ou apagar os números no próprio BarberMeta, ou pedir a exclusão da conta pelo{' '}
            <a href={whatsappUrl('Oi! Tenho uma dúvida sobre a extensão do Agenda Serviço.')} className="font-semibold text-[#D4A85A] underline-offset-2 hover:underline">
              suporte no WhatsApp
            </a>
            . Os dados seguem a Lei Geral de Proteção de Dados (LGPD).
          </p>
        </section>

        <p className="mt-10 text-[13px] text-[#8B8FA8]">
          A extensão não é feita nem mantida pelo Agenda Serviço.
        </p>
      </div>
    </main>
  )
}
