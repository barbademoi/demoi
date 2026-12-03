import Link from 'next/link'
import { exigirDono } from '@/lib/tarefix/dono'
import { extrafixLiberado, extrafixVencido } from '@/lib/tarefix/extrafix'
import { lerConfigExtrafix } from '@/lib/tarefix/extrafixConfig'
import { videoDoLink } from '@/lib/tarefix/videoEmbed'
import { LogoExtrafix } from '@/components/extrafix/Logo'
import { ExtrafixBloqueado } from '../Bloqueado'

export const metadata = { title: 'Como montar o seu plano' }
export const dynamic = 'force-dynamic'

/** EXTRAFIX · a gravação da implantação (o link o admin cadastra no painel de Acessos). */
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
        <h1 className=" text-2xl font-extrabold tracking-tight lg:text-3xl">Como montar o seu plano</h1>
        <p className="mt-1 text-tf-suave">A gravação da implantação: do catálogo ao plano de cada barbeiro.</p>
      </div>

      {!video ? (
        <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-3xl bg-[#0B0B0C] p-6 text-center text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#39FF14] text-2xl text-[#0B0B0C]" aria-hidden>
            ▶
          </span>
          <p className="text-lg font-extrabold">Assim que a gravação da implantação ficar pronta, ela entra aqui.</p>
        </div>
      ) : video.tipo === 'iframe' ? (
        <div className="aspect-video overflow-hidden rounded-3xl bg-black">
          <iframe src={video.src} title="Como montar o seu plano" className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        </div>
      ) : video.tipo === 'arquivo' ? (
        <video src={video.src} controls playsInline preload="metadata" className="aspect-video w-full rounded-3xl bg-black" />
      ) : (
        <a href={video.src} target="_blank" rel="noopener noreferrer" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-3xl bg-[#0B0B0C] p-6 text-center text-white">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#39FF14] text-2xl text-[#0B0B0C]" aria-hidden>
            ▶
          </span>
          <span className="text-lg font-extrabold">Assistir a gravação</span>
        </a>
      )}

      <div className="tf-cartao mt-5 p-5">
        <p className="font-extrabold">Na ordem do vídeo</p>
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
