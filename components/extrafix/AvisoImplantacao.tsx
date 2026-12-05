import Link from 'next/link'
import { LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'

const AO_VIVO = new Date(LANCAMENTO.aoVivo)
const FIM_DA_LIVE = new Date(AO_VIVO.getTime() + 2 * 3600_000)
/** O aviso de boas-vindas some quando acaba a segunda da implantação. */
export const FIM_DO_AVISO = new Date(new Date(LANCAMENTO.fechamento).getTime() + 60_000)

export type MomentoImplantacao = 'antes' | 'agora' | 'hoje' | 'depois'

/** Antes da live, durante (até 2h), no resto da segunda, depois da segunda. */
export function momentoImplantacao(agora: Date): MomentoImplantacao {
  if (agora < AO_VIVO) return 'antes'
  if (agora < FIM_DA_LIVE) return 'agora'
  if (agora < FIM_DO_AVISO) return 'hoje'
  return 'depois'
}

/** Texto da implantação ao vivo conforme o momento (null depois da segunda). */
export function textoImplantacao(agora: Date): { titulo: string; texto: string } | null {
  switch (momentoImplantacao(agora)) {
    case 'antes':
      return { titulo: 'Implantação ao vivo comigo', texto: 'Segunda, 07/12, às 8h30, pelo Google Meet. O link chega no seu WhatsApp no domingo à noite.' }
    case 'agora':
      return { titulo: 'A implantação ao vivo é agora', texto: 'Começou às 8h30, pelo Google Meet. O link está no seu WhatsApp.' }
    case 'hoje':
      return { titulo: 'A implantação ao vivo foi hoje', texto: 'A gravação entra no Como usar assim que ficar pronta.' }
    default:
      return null
  }
}

/** Cartão da implantação (ao vivo até segunda; depois, a gravação, se já tiver). */
export function AvisoImplantacao({ agora, video, comBotaoGuia, embutido = false }: { agora: Date; video: boolean; comBotaoGuia: boolean; embutido?: boolean }) {
  const t = textoImplantacao(agora)
  if (!t && !video && !comBotaoGuia) return null
  return (
    <div className={`space-y-3 text-white ${embutido ? 'border-t border-white/15 pt-4' : 'rounded-3xl bg-[#0B0B0C] p-5'}`}>
      {t ? (
        <div className="flex gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#39FF14] text-xl text-[#0B0B0C]" aria-hidden>
            🎥
          </span>
          <div>
            <p className="font-extrabold text-[#39FF14]">{t.titulo}</p>
            <p className="text-white/85">{t.texto}</p>
          </div>
        </div>
      ) : null}
      {video && (
        <Link href="/tarefix/painel/vendas/como-montar" className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 font-bold">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#39FF14] text-[#0B0B0C]" aria-hidden>
            ▶
          </span>
          Assistir a gravação da implantação
        </Link>
      )}
      {comBotaoGuia && (
        <Link href="/tarefix/painel/vendas/como-usar" className="flex min-h-[48px] items-center justify-center rounded-full bg-[#39FF14] px-5 font-extrabold text-[#0B0B0C]">
          Ver o Como usar (passo a passo)
        </Link>
      )}
    </div>
  )
}
