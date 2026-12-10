/* eslint-disable @next/next/no-img-element */
import Link from 'next/link'
import Icone from './Icone'

/** Topo das telas do 2.0: logo (ou voltar), título e um espaço à direita. */
export default function Cabecalho({
  titulo,
  subtitulo,
  voltar,
  direita,
}: {
  titulo: string
  subtitulo?: string | null
  voltar?: string
  direita?: React.ReactNode
}) {
  return (
    <header className="flex items-center gap-3 px-4 pb-2 pt-[max(16px,env(safe-area-inset-top))]">
      {voltar ? (
        <Link href={voltar} aria-label="Voltar" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-b2-sup2 text-b2-texto ring-1 ring-b2-borda">
          <Icone nome="voltar" />
        </Link>
      ) : (
        <span className="b2-logo-topo grid h-10 w-10 shrink-0 place-items-center">
          <img src="/marca/barbermeta-simbolo-fundo-escuro.svg" alt="BarberMeta" width={36} height={36} className="b2-so-escuro h-9 w-9" />
          <img src="/marca/barbermeta-simbolo-fundo-claro.svg" alt="BarberMeta" width={36} height={36} className="b2-so-claro h-9 w-9" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="b2-titulo truncate text-[20px] font-bold leading-tight">{titulo}</h1>
        {subtitulo && <p className="truncate text-[13px] text-b2-suave">{subtitulo}</p>}
      </div>
      {direita}
    </header>
  )
}
