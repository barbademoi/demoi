import { AvisoImplantacao, FIM_DO_AVISO } from '@/components/extrafix/AvisoImplantacao'
import { Fechavel } from '@/components/extrafix/Fechavel'

/**
 * Aviso grande para quem acabou de comprar: o Como usar já está aí para
 * começar e, depois da live de segunda, a aula de como usar. Some depois da segunda.
 */
export function BoasVindasExtrafix({ agora = new Date(), video, semAula = false }: { agora?: Date; video: boolean; /** a tela já mostra o card da aula */ semAula?: boolean }) {
  if (agora >= FIM_DO_AVISO) return null
  return (
    <Fechavel chave="xf-boas-vindas-1">
      <section className="mb-5 space-y-4 rounded-3xl border-2 border-[#39FF14] bg-[#0B0B0C] p-5 text-white shadow-lg">
        <div>
          <p className="pr-20 text-2xl font-black leading-tight">Bem-vindo ao Extrafix! 🎉</p>
          <p className="mt-1 text-white/85">
            Quer começar agora? O <b className="text-white">Como usar</b> mostra o passo a passo, com as telas: catálogo, equipe, plano de cada barbeiro e por que funciona.
          </p>
        </div>
        <AvisoImplantacao agora={agora} video={video} comBotaoGuia embutido semAula={semAula} />
      </section>
    </Fechavel>
  )
}
