import Link from 'next/link'
import { exigirDono } from '@/lib/tarefix/dono'
import { extrafixLiberado, extrafixVencido } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { videoDoLink } from '@/lib/tarefix/videoEmbed'
import { prazoDaAula } from '@/lib/tarefix/extrafixLancamento'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { ExtrafixBloqueado } from '../Bloqueado'

export const metadata = { title: 'Aula de como usar o Extrafix' }
export const dynamic = 'force-dynamic'

/** EXTRAFIX · a aula de como usar (vídeo do YouTube embutido; o link o admin cadastra no painel de Acessos). */
export default async function ComoMontar() {
  const { empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const video = videoDoLink((await lerConfigExtrafix()).video)
  return (
    <>
      <div className="mb-5">
        <div className="xf-logo-modulo mb-3">
          <LogoExtrafix tamanho={26} sobre="claro" />
        </div>
        <h1 className=" text-2xl font-extrabold tracking-tight lg:text-3xl">Aula de como usar</h1>
        <p className="mt-1 text-tf-suave">Do catálogo ao plano de cada barbeiro, passo a passo.</p>
      </div>

      {!video ? (
        <div className="flex min-h-[16rem] flex-col items-center justify-center gap-3 rounded-3xl bg-[#0B0B0C] px-6 py-8 text-center text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#39FF14] text-2xl text-[#0B0B0C]" aria-hidden>
            ▶
          </span>
          <p className="text-lg font-extrabold">A aula entra aqui {prazoDaAula()}.</p>
          <p className="max-w-sm text-white/70">Você recebe um aviso no celular quando ela estiver no app. Enquanto isso, o Como usar mostra o passo a passo com as telas.</p>
          <Link href="/tarefix/painel/vendas/como-usar" className="mt-1 flex min-h-[44px] items-center rounded-full bg-[#39FF14] px-5 font-extrabold text-[#0B0B0C]">
            Ver o Como usar
          </Link>
        </div>
      ) : video.tipo === 'iframe' ? (
        <div className="aspect-video overflow-hidden rounded-3xl bg-black">
          <iframe src={video.src} title="Aula de como usar o Extrafix" className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
      ) : video.tipo === 'arquivo' ? (
        <video src={video.src} controls playsInline preload="metadata" className="aspect-video w-full rounded-3xl bg-black" />
      ) : (
        <a href={video.src} target="_blank" rel="noopener noreferrer" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-3xl bg-[#0B0B0C] p-6 text-center text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#39FF14] text-2xl text-[#0B0B0C]" aria-hidden>
            ▶
          </span>
          <span className="text-lg font-extrabold">Assistir a aula</span>
        </a>
      )}

      <div className="tf-cartao mt-5 p-5">
        <p className="font-extrabold">Na ordem da aula</p>
        <ol className="mt-2 space-y-1.5 text-tf-suave">
          <li>
            1. Cadastre os serviços e produtos no{' '}
            <Link href="/tarefix/painel/vendas/catalogo" className="font-bold text-[#0E7A3B] underline">
              Catálogo
            </Link>
            .
          </li>
          <li>
            2. Cadastre os barbeiros em{' '}
            <Link href="/tarefix/painel/colaboradores" className="font-bold text-[#0E7A3B] underline">
              Equipe
            </Link>{' '}
            e mande o link de cada um.
          </li>
          <li>
            3. Monte o plano de cada barbeiro em{' '}
            <Link href="/tarefix/painel/plano-vendas" className="font-bold text-[#0E7A3B] underline">
              Planos
            </Link>
            , junto com ele.
          </li>
        </ol>
      </div>
    </>
  )
}
